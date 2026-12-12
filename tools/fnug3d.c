// Fnug i ægte 3D – en lille raymarcher med bløde former (SDF), "maling" direkte på figuren og blødt studielys.
// Bygges:  gcc -O3 -march=native -ffast-math -o /tmp/fnug3d tools/fnug3d.c -lm
// Kørsel:  fnug3d W H yaw x y squash lean blink armL armR zoom camY ss  > rgba.raw
// Styres af tools/make_watch_art.py, som laver alle animationer til uret.
#include <math.h>
#include <stdio.h>
#include <stdlib.h>

typedef struct { float x, y, z; } v3;
static inline v3 V(float x, float y, float z) { v3 r = {x, y, z}; return r; }
static inline v3 add(v3 a, v3 b) { return V(a.x + b.x, a.y + b.y, a.z + b.z); }
static inline v3 sub(v3 a, v3 b) { return V(a.x - b.x, a.y - b.y, a.z - b.z); }
static inline v3 mul(v3 a, float s) { return V(a.x * s, a.y * s, a.z * s); }
static inline v3 vm(v3 a, v3 b) { return V(a.x * b.x, a.y * b.y, a.z * b.z); }
static inline float dot(v3 a, v3 b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static inline float len(v3 a) { return sqrtf(dot(a, a)); }
static inline v3 nrm(v3 a) { return mul(a, 1.f / len(a)); }
static inline v3 mix3(v3 a, v3 b, float t) { return add(mul(a, 1 - t), mul(b, t)); }
static inline float cl(float x, float a, float b) { return x < a ? a : x > b ? b : x; }
static inline float sstep(float a, float b, float x) { float t = cl((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
static inline float smin(float a, float b, float k) { float h = cl(0.5f + 0.5f * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h); }
static inline float sph(v3 p, v3 c, float r) { return len(sub(p, c)) - r; }
static inline float ell(v3 p, v3 c, v3 r) {
    v3 q = sub(p, c);
    float k0 = len(V(q.x / r.x, q.y / r.y, q.z / r.z));
    float k1 = len(V(q.x / (r.x * r.x), q.y / (r.y * r.y), q.z / (r.z * r.z)));
    return k0 * (k0 - 1) / k1;
}
static inline float rbox(v3 q, v3 b, float r) {
    q = V(fabsf(q.x) - b.x, fabsf(q.y) - b.y, fabsf(q.z) - b.z);
    return len(V(fmaxf(q.x, 0), fmaxf(q.y, 0), fmaxf(q.z, 0))) + fminf(fmaxf(q.x, fmaxf(q.y, q.z)), 0) - r;
}
static inline v3 rotX(v3 p, float a) { float c = cosf(a), s = sinf(a); return V(p.x, c * p.y - s * p.z, s * p.y + c * p.z); }
static inline v3 rotY(v3 p, float a) { float c = cosf(a), s = sinf(a); return V(c * p.x + s * p.z, p.y, -s * p.x + c * p.z); }
static inline v3 rotZ(v3 p, float a) { float c = cosf(a), s = sinf(a); return V(c * p.x - s * p.y, s * p.x + c * p.y, p.z); }

// ---- pose ----
static float P_yaw, P_x, P_y, P_squash, P_lean, P_blink, P_armL, P_armR;
// tøj: 0 kasket, 1 vinter (hue+halstørklæde), 2 regn (kasket+paraply), 3 sol (kasket+solbriller), 4 nat (nathue+pyjamas)
// øjne: 0 åbne, 1 glade ∩, 2 sovende ∪
static int P_outfit = 0, P_eyes = 0;

enum { M_FUR, M_CAP, M_POM, M_EYE, M_NOSE, M_BAG, M_LETTER, M_FOOT, M_CLASP, M_BEANIE, M_BAND, M_SCARF, M_UMB, M_STICK, M_GLASS, M_NCAP, M_PJ };

// verden → figurens eget rum (fødder i y=0)
static v3 toObj(v3 p) {
    p = sub(p, V(P_x, P_y, 0));
    p = rotZ(p, -P_lean);
    float sy = 1 - 0.16f * P_squash, sx = 1 + 0.09f * P_squash;
    p = V(p.x / sx, p.y / sy, p.z / sx);
    return rotY(p, -P_yaw);
}

static float map(v3 w, int *mat) {
    v3 p = toObj(w);
    float sy = 1 - 0.16f * P_squash;
    int m = M_FUR;
    // krop: ét blødt "æg" (hoved og krop i ét, som originalen)
    float d = ell(p, V(0, 0.98f, 0), V(0.86f, 0.94f, 0.78f));
    d = smin(d, ell(p, V(0, 0.62f, 0.02f), V(0.84f, 0.62f, 0.76f)), 0.25f);
    // ører
    float ears = fminf(ell(rotZ(sub(p, V(-0.72f, 1.52f, -0.02f)), 0.5f), V(0, 0, 0), V(0.31f, 0.3f, 0.14f)),
                       ell(rotZ(sub(p, V(0.72f, 1.52f, -0.02f)), -0.5f), V(0, 0, 0), V(0.31f, 0.3f, 0.14f)));
    d = smin(d, ears, 0.07f);
    // arme (armL/armR = vinke-vinkel)
    v3 qa = rotZ(sub(p, V(-0.82f, 0.84f, 0.16f)), 0.45f + P_armL); // P_armL > 0 løfter armen (vink)
    float armL = ell(qa, V(0, -0.15f, 0), V(0.17f, 0.27f, 0.17f));
    v3 qb = rotZ(sub(p, V(0.82f, 0.84f, 0.2f)), -(0.3f + P_armR));
    float armR = ell(qb, V(0, -0.15f, 0), V(0.17f, 0.27f, 0.17f));
    d = smin(d, fminf(armL, armR), 0.07f);
    // fødder
    float feet = fminf(ell(p, V(-0.33f, 0.1f, 0.3f), V(0.24f, 0.13f, 0.27f)), ell(p, V(0.33f, 0.1f, 0.3f), V(0.24f, 0.13f, 0.27f)));
    if (feet < d - 0.02f) m = M_FOOT;
    d = smin(d, feet, 0.05f);
    // næse
    float nose = ell(p, V(0, 0.9f, 0.8f), V(0.06f, 0.042f, 0.04f));
    if (nose < d) { d = nose; m = M_NOSE; }
    if (P_outfit == 1) {
        // strikhue med hvid kant og pompon
        float dome = ell(p, V(0, 1.52f, 0.0f), V(0.84f, 0.72f, 0.8f));
        dome = fmaxf(dome, -(p.y - 1.46f));
        if (dome < d) { d = dome; m = M_BEANIE; }
        float band = ell(p, V(0, 1.47f, 0.0f), V(0.88f, 0.13f, 0.84f));
        if (band < d) { d = band; m = M_BAND; }
        float pom = sph(p, V(0, 2.28f, 0.0f), 0.17f);
        if (pom < d) { d = pom; m = M_BAND; }
        // halstørklæde rundt om "halsen" + en snip der hænger ned
        v3 q = sub(p, V(0, 0.74f, 0));
        float sc = len(V(len(V(q.x, 0, q.z * 1.08f)) - 0.86f, q.y * 1.25f, 0)) - 0.1f;
        float tail = rbox(rotZ(sub(p, V(0.5f, 0.48f, 0.66f)), -0.15f), V(0.09f, 0.22f, 0.04f), 0.03f);
        sc = smin(sc, tail, 0.05f);
        if (sc < d) { d = sc; m = M_SCARF; }
    } else if (P_outfit == 4) {
        // nathue: blå, hvid kant, slasket spids med pompon ud til højre
        float dome = ell(p, V(0, 1.52f, 0.0f), V(0.82f, 0.62f, 0.78f));
        dome = fmaxf(dome, -(p.y - 1.46f));
        float t1 = ell(p, V(0.35f, 1.98f, -0.05f), V(0.38f, 0.26f, 0.32f));
        float t2 = ell(p, V(0.72f, 1.86f, -0.05f), V(0.24f, 0.16f, 0.2f));
        float t3 = ell(p, V(0.92f, 1.64f, 0.0f), V(0.13f, 0.12f, 0.12f));
        float nc = smin(smin(dome, t1, 0.15f), smin(t2, t3, 0.08f), 0.1f);
        if (nc < d) { d = nc; m = M_NCAP; }
        float band = ell(p, V(0, 1.47f, 0.0f), V(0.86f, 0.1f, 0.82f));
        if (band < d) { d = band; m = M_BAND; }
        float pom = sph(p, V(0.98f, 1.48f, 0.04f), 0.12f);
        if (pom < d) { d = pom; m = M_BAND; }
    } else {
        // kasket: kuppel + skygge + pompon
        float dome = ell(p, V(0, 1.5f, 0.0f), V(0.8f, 0.6f, 0.77f));
        dome = fmaxf(dome, -(p.y - 1.5f + 0.02f * p.z));
        float brim = ell(rotX(sub(p, V(0, 1.5f, 0.42f)), -0.12f), V(0, 0, 0), V(0.8f, 0.055f, 0.5f));
        brim = fmaxf(brim, -(p.z - 0.05f));
        float cap = smin(dome, brim, 0.04f);
        if (cap < d) { d = cap; m = M_CAP; }
        float pom = sph(p, V(0, 2.14f, 0.02f), 0.11f);
        if (pom < d) { d = pom; m = M_POM; }
    }
    if (P_outfit == 3) {
        // solbriller
        float gl = fminf(rbox(sub(p, V(-0.29f, 1.07f, 0.8f)), V(0.15f, 0.085f, 0.02f), 0.035f),
                         rbox(sub(p, V(0.29f, 1.07f, 0.8f)), V(0.15f, 0.085f, 0.02f), 0.035f));
        gl = fminf(gl, rbox(sub(p, V(0, 1.1f, 0.84f)), V(0.08f, 0.012f, 0.012f), 0.008f));
        gl = fminf(gl, fminf(rbox(sub(p, V(-0.5f, 1.1f, 0.55f)), V(0.012f, 0.012f, 0.25f), 0.008f), rbox(sub(p, V(0.5f, 1.1f, 0.55f)), V(0.012f, 0.012f, 0.25f), 0.008f)));
        if (gl < d) { d = gl; m = M_GLASS; }
    }
    if (P_outfit == 2) {
        // paraply i venstre hånd: skærm med ribber + stang
        v3 c = V(-0.3f, 1.36f, 0.05f);
        v3 q = sub(p, c);
        float ang = atan2f(q.z, q.x);
        float R = 1.42f + 0.035f * cosf(8 * ang);
        float shell = fabsf(len(q) - R) - 0.022f;
        shell = fmaxf(shell, -(q.y - R * 0.62f));
        if (shell < d) { d = shell; m = M_UMB; }
        v3 a = V(-0.3f, 1.36f + R, 0.05f), b = V(-0.92f, 0.62f, 0.3f);
        v3 ab = sub(b, a), ap = sub(p, a);
        float h = cl(dot(ap, ab) / dot(ab, ab), 0, 1);
        float stick = len(sub(ap, mul(ab, h))) - 0.028f;
        float tip = sph(p, add(a, V(0, 0.04f, 0)), 0.045f);
        stick = fminf(stick, tip);
        if (stick < d) { d = stick; m = M_STICK; }
    }
    // taske i højre hånd
    v3 hand = add(V(0.82f, 0.84f, 0.2f), rotZ(V(0, -0.38f, 0), 0.3f + P_armR));
    v3 qbag = sub(p, add(hand, V(0.02f, -0.3f, 0.12f)));
    float bag = rbox(qbag, V(0.19f, 0.15f, 0.08f), 0.06f);
    if (bag < d) { d = bag; m = M_BAG; }
    float handle = len(V(len(V(qbag.x, qbag.y - 0.2f, 0)) - 0.12f, qbag.z, 0)) - 0.022f;
    handle = fmaxf(handle, -(qbag.y - 0.2f));
    if (handle < d) { d = handle; m = M_BAG; }
    float letter = rbox(rotZ(sub(qbag, V(0.02f, 0.2f, 0)), 0.25f), V(0.11f, 0.07f, 0.015f), 0.008f);
    if (letter < d) { d = letter; m = M_LETTER; }
    float clasp = rbox(sub(qbag, V(0, 0.04f, 0.14f)), V(0.03f, 0.03f, 0.01f), 0.01f);
    if (clasp < d) { d = clasp; m = M_CLASP; }
    if (mat) *mat = m;
    return d * fminf(sy, 1.f);
}

static v3 normal(v3 p) {
    const float e = 0.0025f;
    return nrm(V(map(add(p, V(e, 0, 0)), 0) - map(sub(p, V(e, 0, 0)), 0),
                 map(add(p, V(0, e, 0)), 0) - map(sub(p, V(0, e, 0)), 0),
                 map(add(p, V(0, 0, e)), 0) - map(sub(p, V(0, 0, e)), 0)));
}
static float shadow(v3 ro, v3 rd) {
    float res = 1, t = 0.05f;
    for (int i = 0; i < 72 && t < 3; i++) { float h = map(add(ro, mul(rd, t)), 0); if (h < 0.001f) return 0; res = fminf(res, 8 * h / t); t += cl(h * 0.7f, 0.01f, 0.12f); }
    return cl(res, 0, 1);
}
static float occl(v3 p, v3 n) { float o = 0, s = 1; for (int i = 1; i <= 5; i++) { float h = 0.04f * i; o += (h - map(add(p, mul(n, h)), 0)) * s; s *= 0.75f; } return cl(1 - 2.2f * o, 0, 1); }

static const v3 FUR = {1.0f, 0.70f, 0.52f};
static const v3 CREAM = {1.0f, 0.92f, 0.82f};
static const v3 MINT = {0.30f, 0.70f, 0.58f};

// "maling" på figuren (i figurens eget rum)
static v3 paint(int m, v3 p, float *gloss, float *sheen) {
    *gloss = 0; *sheen = 0.25f;
    if (m == M_CAP) {
        *gloss = 0.5f; *sheen = 0.1f;
        v3 c = MINT;
        // hvid kuvert foran på kasketten
        if (p.z > 0.3f && p.y > 1.64f) {
            float ex = fabsf(p.x), ey = p.y - 1.86f;
            if (ex < 0.16f && fabsf(ey) < 0.11f) {
                c = V(0.98f, 0.98f, 0.96f);
                float vline = fabsf(ey - (-0.02f + ex * 0.8f)); // V'et i kuverten (fra hjørnerne ned til midten)
                if (vline < 0.018f) c = mix3(c, MINT, 0.85f);
            }
        }
        // skyggen er lidt mørkere
        if (p.y < 1.56f) c = mul(c, 0.86f);
        return c;
    }
    if (m == M_POM) { *gloss = 0.2f; return V(1.0f, 0.55f, 0.66f); }
    if (m == M_BEANIE) { // rød strik med hvide striber
        float st = fmodf(p.y * 9.0f + 20, 1.f);
        v3 c = V(0.9f, 0.27f, 0.33f);
        if (p.y > 1.62f && p.y < 1.98f && st > 0.78f) c = V(0.98f, 0.94f, 0.92f);
        float rib = 0.92f + 0.08f * cosf(atan2f(p.z, p.x) * 22);
        return mul(c, rib);
    }
    if (m == M_BAND) { float rib = 0.93f + 0.07f * cosf(atan2f(p.z, p.x) * 30); return mul(V(0.99f, 0.96f, 0.93f), rib); }
    if (m == M_SCARF) {
        float st = fmodf(fabsf(atan2f(p.z, p.x)) * 3.0f + p.y * 6, 1.f);
        return st > 0.8f ? V(0.98f, 0.94f, 0.92f) : V(0.88f, 0.24f, 0.32f);
    }
    if (m == M_NCAP) { // blå med gule stjerner
        v3 c = V(0.32f, 0.38f, 0.82f);
        float sx = fmodf(p.x * 4.3f + 10.3f, 1.f) - 0.5f, sy = fmodf(p.y * 4.3f + 10.7f, 1.f) - 0.5f;
        if (p.z > -0.2f && len(V(sx, sy, 0)) < 0.11f) c = V(1.0f, 0.86f, 0.35f);
        return c;
    }
    if (m == M_UMB) { *gloss = 0.4f; *sheen = 0.1f; return V(1.0f, 0.58f, 0.36f); }
    if (m == M_STICK) { *gloss = 0.5f; return V(0.55f, 0.32f, 0.2f); }
    if (m == M_GLASS) { *gloss = 1.6f; *sheen = 0; return V(0.04f, 0.04f, 0.07f); }
    if (m == M_EYE) {
        *gloss = 1;
        // mørk lilla-blå med lys nederst, to hvide glimt
        float side = p.x < 0 ? -0.3f : 0.3f;
        float lx = p.x - side, ly = p.y - 1.1f;
        v3 c = mix3(V(0.10f, 0.08f, 0.2f), V(0.32f, 0.24f, 0.5f), sstep(-0.02f, -0.15f, ly));
        float h1 = len(V(lx - 0.055f, ly - 0.07f, 0)), h2 = len(V(lx + 0.06f, ly + 0.08f, 0));
        if (h1 < 0.062f) c = V(1.3f, 1.3f, 1.3f);
        else if (h2 < 0.03f) c = V(1.1f, 1.1f, 1.1f);
        return c;
    }
    if (m == M_NOSE) { *gloss = 0.6f; return V(0.86f, 0.45f, 0.4f); }
    if (m == M_BAG) { *gloss = 0.35f; return MINT; }
    if (m == M_CLASP) { *gloss = 0.5f; return V(0.95f, 0.95f, 0.9f); }
    if (m == M_LETTER) {
        v3 c = V(0.99f, 0.97f, 0.94f);
        return c;
    }
    // pels
    v3 c = FUR;
    // lysere top, varm bund
    c = mix3(c, V(1.0f, 0.8f, 0.64f), sstep(0.9f, 1.8f, p.y) * 0.6f);
    if (m == M_FOOT) c = mix3(FUR, V(1.0f, 0.68f, 0.5f), 0.3f);
    // creme mave og mule
    float belly = 1 - sstep(0.85f, 1.05f, len(V(p.x / 0.6f, (p.y - 0.6f) / 0.5f, 0)));
    belly *= sstep(0.25f, 0.5f, p.z);
    float muzzle = 1 - sstep(0.8f, 1.0f, len(V(p.x / 0.2f, (p.y - 0.86f) / 0.12f, 0)));
    muzzle *= sstep(0.5f, 0.7f, p.z);
    c = mix3(c, CREAM, fmaxf(belly, muzzle * 0.8f));
    if (P_outfit == 4 && p.y < 0.74f && m != M_FOOT) {
        // stribet pyjamas med hvid krave og knapper
        float stripe = fmodf(atan2f(p.z, p.x) * 6.0f + 50, 1.f);
        v3 pj = stripe > 0.75f ? V(0.98f, 0.98f, 1.0f) : V(0.72f, 0.8f, 0.98f);
        if (p.z > 0.3f && fabsf(p.x) < 0.32f && p.y > 0.74f - 0.9f * fabsf(p.x) - 0.05f) pj = V(0.97f, 0.97f, 1.0f); // krave
        if (p.z > 0.5f && fabsf(p.x) < 0.035f && fmodf(p.y * 6.5f, 1.f) < 0.3f && p.y < 0.6f) pj = V(0.3f, 0.36f, 0.75f); // knapper
        float edge = sstep(0.74f, 0.7f, p.y);
        c = mix3(c, pj, edge);
    }
    // kinder
    float ch = fmaxf(1 - sstep(0.6f, 1.0f, len(V((p.x + 0.5f) / 0.13f, (p.y - 0.86f) / 0.08f, 0))),
                     1 - sstep(0.6f, 1.0f, len(V((p.x - 0.5f) / 0.13f, (p.y - 0.86f) / 0.08f, 0))));
    ch *= sstep(0.3f, 0.5f, p.z);
    c = mix3(c, V(1.0f, 0.5f, 0.55f), 0.75f * ch);
    // ører: lyserød inderside
    for (int s = -1; s <= 1; s += 2) {
        v3 e = rotZ(sub(p, V(0.72f * s, 1.52f, -0.02f)), -0.5f * s);
        float in = 1 - sstep(0.55f, 0.85f, len(V(e.x / 0.22f, e.y / 0.21f, 0)));
        in *= sstep(-0.02f, 0.06f, e.z);
        c = mix3(c, V(1.0f, 0.55f, 0.62f), in);
    }
    // øjne: store, blanke, mørk lilla med to glimt (malet på, så formen er præcis)
    if (p.z > 0.4f) {
        for (int s = -1; s <= 1; s += 2) {
            float ex = p.x - s * 0.29f, ey = p.y - 1.06f;
            if (P_blink > 0.6f || P_eyes) { // lukket øje: glad bue ∩, eller sovende bue ∪
                float arc = P_eyes == 2 ? ey - (-0.04f + 2.6f * ex * ex) : ey - (0.02f - 3.2f * ex * ex);
                if (fabsf(ex) < 0.14f && fabsf(arc) < 0.022f) return V(0.3f, 0.15f, 0.14f);
                continue;
            }
            float ry = 0.19f * (1 - 0.93f * P_blink) + 0.012f;
            float e = len(V(ex / 0.165f, ey / ry, 0));
            if (e < 1) {
                *gloss = 1.2f; *sheen = 0;
                v3 c = mix3(V(0.07f, 0.06f, 0.16f), V(0.3f, 0.24f, 0.5f), sstep(-0.02f, -0.18f, ey));
                float h1 = len(V(ex - 0.055f, ey - 0.075f, 0)), h2 = len(V(ex + 0.06f, ey + 0.085f, 0));
                if (h1 < 0.066f) return V(2.2f, 2.2f, 2.2f);
                if (h2 < 0.032f) return V(1.8f, 1.8f, 1.8f);
                return c;
            }
        }
    }
    // munden: ω under næsen
    if (p.z > 0.6f) {
        for (int s = -1; s <= 1; s += 2) {
            float dx = p.x - s * 0.05f, dy = p.y - 0.865f;
            float r = len(V(dx, dy, 0));
            if (dy < 0.004f && fabsf(r - 0.05f) < 0.011f) c = V(0.35f, 0.16f, 0.14f);
        }
    }
    return c;
}

int main(int argc, char **argv) {
    if (argc < 14) { fprintf(stderr, "brug: W H yaw x y squash lean blink armL armR zoom camY ss\n"); return 1; }
    int W = atoi(argv[1]), H = atoi(argv[2]);
    P_yaw = atof(argv[3]); P_x = atof(argv[4]); P_y = atof(argv[5]); P_squash = atof(argv[6]); P_lean = atof(argv[7]);
    P_blink = atof(argv[8]); P_armL = atof(argv[9]); P_armR = atof(argv[10]);
    float zoom = atof(argv[11]), camY = atof(argv[12]);
    int SS = atoi(argv[13]);
    if (argc > 14) P_outfit = atoi(argv[14]);
    if (argc > 15) P_eyes = atoi(argv[15]);

    v3 ro = V(0, camY + 0.35f, 6.0f), ta = V(0, camY, 0);
    v3 fw = nrm(sub(ta, ro)), rt = nrm(V(-fw.z, 0, fw.x));
    v3 up = V(rt.y * fw.z - rt.z * fw.y, rt.z * fw.x - rt.x * fw.z, rt.x * fw.y - rt.y * fw.x);
    v3 key = nrm(V(-0.55f, 0.85f, 0.75f)), fill = nrm(V(0.8f, 0.25f, 0.5f)), rim = nrm(V(0.3f, 0.5f, -0.9f));
    unsigned char *img = malloc((size_t)W * H * 4);
    for (int y = 0; y < H; y++) for (int x = 0; x < W; x++) {
        v3 acc = V(0, 0, 0); float aacc = 0;
        for (int sy = 0; sy < SS; sy++) for (int sx = 0; sx < SS; sx++) {
            float u = ((x + (sx + 0.5f) / SS) / W * 2 - 1) * ((float)W / H) * zoom;
            float v = -((y + (sy + 0.5f) / SS) / H * 2 - 1) * zoom;
            v3 rd = nrm(add(add(mul(fw, 2.6f), mul(rt, u)), mul(up, v)));
            float t = 0; int hit = 0;
            for (int i = 0; i < 200 && t < 14; i++) { float h = map(add(ro, mul(rd, t)), 0); if (h < 0.0005f) { hit = 1; break; } t += h * 0.8f; }
            v3 col = V(0, 0, 0); float a = 0;
            if (hit) {
                v3 p = add(ro, mul(rd, t));
                int m; map(p, &m);
                v3 n = normal(p);
                float gloss, sheen;
                v3 alb = paint(m, toObj(p), &gloss, &sheen);
                float nk = dot(n, key);
                float sh = nk > 0.1f ? shadow(add(p, mul(n, 0.02f)), key) : 1.f;
                sh = 1 - (1 - sh) * sstep(0.1f, 0.35f, nk); // ingen "selv-skygge-ringe" ved skyggegrænsen
                float ao = occl(p, n);
                // blødt "wrap"-lys giver den bløde plys-følelse
                float wrap = m == M_FUR || m == M_FOOT ? 0.35f : 0.12f;
                float dk = cl((dot(n, key) + wrap) / (1 + wrap), 0, 1) * (0.25f + 0.75f * sh);
                float df = cl((dot(n, fill) + 0.3f) / 1.3f, 0, 1);
                float sky = 0.55f + 0.45f * n.y;
                float fres = powf(1 - cl(dot(n, mul(rd, -1)), 0, 1), 2.5f);
                v3 hv = nrm(sub(key, rd));
                float spec = gloss * powf(cl(dot(n, hv), 0, 1), 70) * 1.4f * sh;
                float soft = sheen * powf(cl(dot(n, hv), 0, 1), 6) * 0.35f * sh;
                col = mul(vm(alb, V(1.08f, 1.0f, 0.94f)), 1.15f * dk);
                col = add(col, mul(vm(alb, V(0.55f, 0.62f, 0.85f)), 0.35f * df * ao));
                col = add(col, mul(vm(alb, V(0.5f, 0.46f, 0.6f)), 0.55f * sky * ao));
                if (m == M_FUR || m == M_FOOT) col = add(col, mul(V(0.9f, 0.32f, 0.18f), 0.14f * (1 - dk) * ao)); // varm "subsurface"
                float rl = cl(dot(n, rim) + 0.2f, 0, 1);
                col = add(col, mul(V(1.0f, 0.78f, 0.62f), 0.55f * fres * rl * ao)); // kant-lys bagfra
                col = add(col, V(spec + soft, spec + soft, spec + soft));
                if (alb.x > 1.5f) col = V(1.7f, 1.7f, 1.7f); // glimt i øjnene: helt hvide efter tonemap
                a = 1;
            } else if (rd.y < 0) {
                // blød skygge/glød på "gulvet"
                float tg = -ro.y / rd.y; v3 g = add(ro, mul(rd, tg));
                float hgt = cl(P_y / 0.8f, 0, 1);
                float r = len(V((g.x - P_x) / (0.95f - 0.35f * hgt), 0, g.z / (0.55f - 0.15f * hgt)));
                float k = (1 - sstep(0.0f, 1.0f, r)) * (0.55f - 0.35f * hgt);
                col = mul(V(1.0f, 0.6f, 0.45f), k * 0.55f); a = k;
            }
            acc = add(acc, col); aacc += a;
        }
        float inv = 1.f / (SS * SS);
        acc = mul(acc, inv); aacc *= inv;
        // filmisk tonemap + gamma
        v3 c = V(acc.x / (1 + 0.3f * acc.x), acc.y / (1 + 0.3f * acc.y), acc.z / (1 + 0.3f * acc.z));
        c = V(powf(cl(c.x * 1.15f, 0, 1), 0.85f), powf(cl(c.y * 1.15f, 0, 1), 0.85f), powf(cl(c.z * 1.15f, 0, 1), 0.85f));
        unsigned char *px = img + 4 * ((size_t)y * W + x);
        // præmultipliceret → rett alfa
        float al = cl(aacc, 0, 1);
        px[0] = (unsigned char)(255 * (al > 0 ? cl(c.x / fmaxf(al, 1e-3f), 0, 1) : 0));
        px[1] = (unsigned char)(255 * (al > 0 ? cl(c.y / fmaxf(al, 1e-3f), 0, 1) : 0));
        px[2] = (unsigned char)(255 * (al > 0 ? cl(c.z / fmaxf(al, 1e-3f), 0, 1) : 0));
        px[3] = (unsigned char)(255 * al);
    }
    fwrite(img, 1, (size_t)W * H * 4, stdout);
    return 0;
}
