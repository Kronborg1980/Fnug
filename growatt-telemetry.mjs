/**
 * Read-only Growatt MIN/TLX decoding.
 * API mapping follows Growatt OpenAPI V1 (device type 7) and the
 * growattServer/Home Assistant MIN integration.
 * Power fields in the API are Watts, energy fields are kWh.
 * Missing values remain null: never turn an absent sensor into zero.
 */
export const DEVICE_TYPES = Object.freeze({
  1: "inverter", 2: "storage", 3: "other/meter", 4: "max",
  5: "sph/mix", 6: "spa", 7: "min/tlx", 8: "pcs", 9: "hps", 10: "pbd"
});
export function usableOverview(data){
 if(data?.ok!==true)return false;
 if(data.diagnostics?.latestData===true&&['solarKw','homeKw','gridKw','batteryKw','socPct'].some(k=>typeof data.telemetry?.[k]==='number'&&Number.isFinite(data.telemetry[k])))return true;
 const map=data.diagnostics?.deviceTypeMap||{};
 return data.readOnly===true&&data.diagnostics?.plantData===true&&!map['7']&&['1','2','4','5','6','8','9','10'].some(k=>map[k])&&typeof data.plant?.todayKwh==='number'&&Number.isFinite(data.plant.todayKwh)&&data.plant.todayKwh>=0;
}

export function finiteNumber(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string" || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value.trim())) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
export function pickNumber(source, names) {
  if (!source || typeof source !== "object") return null;
  for (const name of names) {
    if (Object.hasOwn(source, name)) {
      const value = finiteNumber(source[name]);
      if (value !== null) return value;
    }
  }
  return null;
}
export function selectMinDevice(devices) {
  // Only the numeric type is reliable; model names may be encoded product IDs.
  return Array.isArray(devices)
    ? devices.find(d => d && Number(d.type) === 7 && typeof d.device_sn === "string"
      && /^[a-zA-Z0-9_-]{1,64}$/.test(d.device_sn)) || null
    : null;
}
export function extractMinPayload(payload) {
  if (!payload || typeof payload !== "object") return null;
  if (Object.hasOwn(payload, "error_code") && Number(payload.error_code) !== 0) return null;
  if (Object.hasOwn(payload, "code") && Number(payload.code) !== 0) return null;
  let value = payload.data;
  if (!value || typeof value !== "object") return null;
  for (const key of ["min", "tlx", "list", "data"]) {
    if (Array.isArray(value[key])) value = value[key][0];
    else if (value[key] && typeof value[key] === "object") value = value[key];
  }
  if (Array.isArray(value)) value = value[0];
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value;
}
function wattsToKw(value) {
  return value === null || value < 0 || value > 250000 ? null : Math.round(value / 10) / 100;
}
function sumPresent(source, fields) {
  const numbers=fields.map(key=>pickNumber(source,[key])).filter(x=>x!==null && x>=0);
  return numbers.length ? numbers.reduce((a,b)=>a+b,0) : null;
}
function todayTotals(raw){
  const k=keys=>{const v=pickNumber(raw,keys);return v!==null&&v>=0&&v<1000?v:null;};
  return {homeTodayKwh:k(["elocalLoadToday","eLocalLoadToday"]),importTodayKwh:k(["etoUserToday","eToUserToday"]),
    exportTodayKwh:k(["etoGridToday","eToGridToday"]),chargeTodayKwh:k(["echargeToday","echarge1Today","eChargeToday","eBatChargeToday"]),
    dischargeTodayKwh:k(["edischargeToday","edischarge1Today","eDischargeToday","eBatDisChargeToday"])};
}

export function normalizeMinTelemetry(raw) {
  const empty = {solarKw:null,homeKw:null,gridKw:null,socPct:null,batteryKw:null,
    gridDirection:null,batteryDirection:null,pvTodayKwh:null,measurementTime:null,source:"Growatt MIN/TLX OpenAPI V1"};
  if (!raw || typeof raw!=="object") return empty;
  let pv = pickNumber(raw,["ppv","Ppv","pvPower"]);
  if (pv === null) pv = sumPresent(raw,["ppv1","ppv2","ppv3","ppv4"]);
  const home = pickNumber(raw,["pacToLocalLoad","totalHouseholdLoad"]);
  const imported = pickNumber(raw,["pacToUserTotal"]);
  const exported = pickNumber(raw,["pacToGridTotal"]);
  let gridKw=null,gridDirection=null;
  if(imported!==null && exported!==null && imported>=0 && exported>=0) {
    const net=imported-exported;
    gridKw=wattsToKw(Math.abs(net));
    gridDirection=net>0?"Import fra net":net<0?"Eksport til net":"Balance";
  } else if(imported!==null && imported>0 && exported===null) {
    gridKw=wattsToKw(imported);gridDirection="Import fra net (delmåling)";
  } else if(exported!==null && exported>0 && imported===null) {
    gridKw=wattsToKw(exported);gridDirection="Eksport til net (delmåling)";
  }
  let soc=pickNumber(raw,["bmsSoc","bdc1Soc","totalBatteryPackSoc","soc"]);
  if(soc!==null && (soc<0||soc>100))soc=null;
  let charging=sumPresent(raw,["bdc1ChargePower","bdc2ChargePower"]);
  let discharging=sumPresent(raw,["bdc1DischargePower","bdc2DischargePower"]);
  if(charging===null)charging=pickNumber(raw,["totalBatteryPackChargingPower","pCharge","pcharge"]);
  if(discharging===null)discharging=pickNumber(raw,["pDischarge","pdischarge"]);
  const chargeValid=charging!==null && charging>=0;
  const dischargeValid=discharging!==null && discharging>=0;
  let batteryKw=null,batteryDirection=null;
  if(chargeValid || dischargeValid) {
    const net=(chargeValid?charging:0)-(dischargeValid?discharging:0);
    batteryKw=wattsToKw(Math.abs(net));
    batteryDirection=net>0?"Opladning":net<0?"Afladning":"Standby";
  }
  const pvToday=pickNumber(raw,["epvToday"]);
  const time=raw.time??raw.last_update_time??null;
  return {
    solarKw:wattsToKw(pv),homeKw:wattsToKw(home),gridKw,socPct:soc,
    batteryKw,gridDirection,batteryDirection,pvTodayKwh:pvToday!==null&&pvToday>=0?pvToday:null,...todayTotals(raw),
    measurementTime:typeof time==="string"?time.slice(0,32):null,source:"Growatt MIN/TLX OpenAPI V1"
  };
}
export function determineMinDiagnostic(devices,payload) {
  const chosen=selectMinDevice(devices),raw=extractMinPayload(payload);
  return {deviceType:chosen?"MIN/TLX (type 7)":null,
    latestData:!!(chosen&&raw),
    fieldNames:raw?Object.keys(raw).filter(k=>/^(ppv|pac|soc|bms|bdc|pv|epv|eac|psystem|pcharge|pdischarge|time)/i.test(k)).slice(0,60):[]};
}

/**
 * Growatt WIT (hybrid inverter, newer OpenAPI V4 only). Read-only.
 * Fields from V4 queryLastData: ppv (W, solar), soc (%), batPower (W), pacToUserTotal (W bought),
 * pacToGridTotal (W sold), plocalLoadTotal (W, house), epvToday (kWh), calendar (ms).
 * The battery's direction is taken from the energy balance, since the sign of batPower is not documented.
 */
export function witLastData(payload){
  const data=payload?.data;
  const list=Array.isArray(data?.wit)?data.wit:Array.isArray(data)?data:data&&typeof data==="object"?[data]:[];
  const raw=list[0];
  return raw&&typeof raw==="object"?raw:null;
}
export function witDevice(payload){
  const out=[];
  const walk=(value,depth=0)=>{
    if(depth>4||!value||typeof value!=="object")return;
    if(Array.isArray(value)){value.forEach(v=>walk(v,depth+1));return;}
    if(typeof value.deviceSn==="string"&&String(value.deviceType||"").toLowerCase()==="wit")out.push(value.deviceSn);
    else Object.values(value).forEach(v=>walk(v,depth+1));
  };
  walk(payload?.data);
  return out.find(sn=>/^[A-Za-z0-9_-]{1,64}$/.test(sn))||null;
}
export function normalizeWitTelemetry(raw){
  const empty={solarKw:null,homeKw:null,gridKw:null,socPct:null,batteryKw:null,gridDirection:null,batteryDirection:null,pvTodayKwh:null,measurementTime:null,source:"Growatt WIT OpenAPI V4"};
  if(!raw)return empty;
  const kw=w=>w===null?null:Math.round(w/10)/100;
  const pv=pickNumber(raw,["ppv"]),soc=pickNumber(raw,["soc","bmsSoc"]),bat=pickNumber(raw,["batPower"]);
  const buy=pickNumber(raw,["pacToUserTotal"]),sell=pickNumber(raw,["pacToGridTotal"]),home=pickNumber(raw,["plocalLoadTotal"]);
  let gridKw=null,gridDirection=null;
  if(buy!==null||sell!==null){
    const net=(buy||0)-(sell||0);
    gridKw=kw(Math.abs(net));
    gridDirection=Math.abs(net)<20?"Balance":net>0?"Import fra net":"Eksport til net";
  }
  let batteryKw=bat===null?null:kw(Math.abs(bat)),batteryDirection=null;
  if(batteryKw!==null){
    if(batteryKw<0.02)batteryDirection="Standby";
    else if(pv!==null&&home!==null&&gridKw!==null){
      const flowIn=(pv||0)+(buy||0)-(sell||0)-(home||0);
      batteryDirection=flowIn>=0?"Opladning":"Afladning";
    }else batteryDirection=bat<0?"Opladning":"Afladning"; // WIT: negative batPower is charging (measured 18 Nov)
  }
  const pvToday=pickNumber(raw,["epvToday"]);
  const at=finiteNumber(raw.calendar);
  let time=null;
  // Growatt stores the inverter's local wall clock as if it were China time: read it back that way.
  if(at){const d=new Date(at);const f=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Shanghai",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit"}).format(d);time=f.replace("T"," ");}
  return {...empty,solarKw:kw(pv),homeKw:kw(home),gridKw,socPct:soc!==null&&soc>=0&&soc<=100?soc:null,batteryKw,gridDirection,batteryDirection,
    pvTodayKwh:pvToday!==null&&pvToday>=0?pvToday:null,...todayTotals(raw),measurementTime:time};
}
