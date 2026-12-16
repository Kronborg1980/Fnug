"""Laver Fnugs signeringsnøgle ud fra den hemmelige tekst FNUG_SIGNING_SEED (GitHub Secret).

Samme tekst giver altid PRÆCIS samme nøgle og certifikat, så nye versioner kan installeres oven på de gamle.
Nøglen findes kun i byggeriets midlertidige mappe – aldrig i repoet eller andre steder.

Brug (i GitHub Actions):  python3 tools/make_signing_key.py <ud.p12>   (læser FNUG_SIGNING_SEED fra miljøet)
Skriver FNUG_KEYSTORE og FNUG_KEYSTORE_PASS til $GITHUB_ENV (kodeordet skjules i loggen).
"""
import datetime
import hashlib
import hmac
import os
import sys

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.hazmat.primitives.serialization import pkcs12
from cryptography.x509.oid import NameOID


class Drbg:
    """HMAC-DRBG (SHA-256) – deterministisk tilfældighed ud fra den hemmelige tekst."""

    def __init__(self, seed: bytes):
        self.k = b"\x00" * 32
        self.v = b"\x01" * 32
        self._update(seed)

    def _update(self, data=b""):
        self.k = hmac.new(self.k, self.v + b"\x00" + data, hashlib.sha256).digest()
        self.v = hmac.new(self.k, self.v, hashlib.sha256).digest()
        if data:
            self.k = hmac.new(self.k, self.v + b"\x01" + data, hashlib.sha256).digest()
            self.v = hmac.new(self.k, self.v, hashlib.sha256).digest()

    def bytes(self, n: int) -> bytes:
        out = b""
        while len(out) < n:
            self.v = hmac.new(self.k, self.v, hashlib.sha256).digest()
            out += self.v
        self._update()
        return out[:n]

    def int_bits(self, bits: int) -> int:
        return int.from_bytes(self.bytes(bits // 8), "big")


SMALL = [p for p in range(3, 2000) if all(p % q for q in range(2, int(p ** 0.5) + 1))]


def is_prime(n: int, rng: Drbg) -> bool:
    if n < 2:
        return False
    for p in SMALL:
        if n % p == 0:
            return n == p
    d, r = n - 1, 0
    while d % 2 == 0:
        d //= 2
        r += 1
    for _ in range(40):
        a = 2 + rng.int_bits(256) % (n - 3)
        x = pow(a, d, n)
        if x in (1, n - 1):
            continue
        for _ in range(r - 1):
            x = pow(x, 2, n)
            if x == n - 1:
                break
        else:
            return False
    return True


def gen_prime(rng: Drbg, bits: int, e: int) -> int:
    while True:
        c = rng.int_bits(bits) | (3 << (bits - 2)) | 1  # to øverste bits sat → produktet får fuld længde
        if is_prime(c, rng) and (c - 1) % e != 0:
            return c


def make_key(seed: str):
    if len(seed) < 24:
        raise SystemExit("FNUG_SIGNING_SEED er for kort – brug mindst 24 tegn (gerne 40+)")
    rng = Drbg(hashlib.sha256(b"fnug-signing-v1:" + seed.encode()).digest())
    e = 65537
    while True:
        p = gen_prime(rng, 1536, e)
        q = gen_prime(rng, 1536, e)
        if p != q:
            break
    if p < q:
        p, q = q, p
    n = p * q
    d = pow(e, -1, (p - 1) * (q - 1))
    priv = rsa.RSAPrivateNumbers(
        p=p, q=q, d=d, dmp1=d % (p - 1), dmq1=d % (q - 1), iqmp=pow(q, -1, p),
        public_numbers=rsa.RSAPublicNumbers(e, n),
    ).private_key()
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "Fnug"), x509.NameAttribute(NameOID.ORGANIZATION_NAME, "Lasse Kronborg")])
    cert = (
        x509.CertificateBuilder()
        .subject_name(name)
        .issuer_name(name)
        .public_key(priv.public_key())
        .serial_number(int.from_bytes(hashlib.sha256(b"fnug-serial:" + seed.encode()).digest()[:8], "big") | 1)
        .not_valid_before(datetime.datetime(2026, 12, 1, tzinfo=datetime.timezone.utc))
        .not_valid_after(datetime.datetime(2076, 12, 1, tzinfo=datetime.timezone.utc))
        .sign(priv, hashes.SHA256())  # RSA PKCS#1 v1.5 er deterministisk → samme certifikat hver gang
    )
    password = hashlib.sha256(b"fnug-keystore-pass:" + seed.encode()).hexdigest()[:32]
    return priv, cert, password


def main():
    out = sys.argv[1]
    seed = os.environ.get("FNUG_SIGNING_SEED", "")
    priv, cert, password = make_key(seed)
    data = pkcs12.serialize_key_and_certificates(b"fnug", priv, cert, None, serialization.BestAvailableEncryption(password.encode()))
    with open(out, "wb") as f:
        f.write(data)
    os.chmod(out, 0o600)
    print(f"::add-mask::{password}")  # skjul kodeordet i byggeloggen
    env_file = os.environ.get("GITHUB_ENV")
    if env_file:
        with open(env_file, "a") as f:
            f.write(f"FNUG_KEYSTORE={out}\nFNUG_KEYSTORE_PASS={password}\n")
    print("Signeringsnøgle klar · certifikat sha256 " + cert.fingerprint(hashes.SHA256()).hex()[:16] + "…")


if __name__ == "__main__":
    main()
