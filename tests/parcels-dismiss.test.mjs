import test from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./helpers.mjs";
import { dismissParcels, parcelsNow, goneList } from "../parcels.mjs";

test("en pakke Lasse har fået, forsvinder fra widgetten og bliver væk", async () => {
  const env = makeEnv();
  await env.FNUG.put("parcel:now", JSON.stringify({ list: [{ id: "GLS123", status: "onway", carrier: "GLS", from: "Zalando" }, { id: "PN9", status: "today", carrier: "PostNord", from: "" }], at: 1 }));
  const miss = await dismissParcels(env, "DHL");
  assert.equal(miss.removed.length, 0);
  const r = await dismissParcels(env, "zalando");
  assert.deepEqual(r.removed.map((p) => p.id), ["GLS123"]);
  assert.deepEqual((await parcelsNow(env)).list.map((p) => p.id), ["PN9"]);
  assert.ok((await goneList(env)).includes("GLS123"));
  await dismissParcels(env, "alle");
  assert.equal((await parcelsNow(env)).list.length, 0);
});
