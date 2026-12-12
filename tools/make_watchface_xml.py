"""Skriver urskiverne. Kør: python3 tools/make_watchface_xml.py

  stabil – Watch Face Format v1, den udgave der er bekræftet virker på Lasses ur
  fuld   – Watch Face Format v2 (tools/make_watchface_full.py): vejr, tøj efter vejret, jubel, tryk-genveje, parallakse
"""
import os
BASE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../app/android/watchface/src")
OUT = os.path.join(BASE, "stabil/res/raw/watchface.xml")
os.makedirs(os.path.dirname(OUT), exist_ok=True)
P = "dk.kronborg.fnug/dk.kronborg.fnug.wear."
TXT = lambda size, color, tmpl, params, w="MEDIUM": f'<Font family="SYNC_TO_DEVICE" size="{size}" weight="{w}" color="{color}"><Template>{tmpl}{"".join(f"<Parameter expression=\"{p}\" />" for p in params)}</Template></Font>'
DIM = '<Variant mode="AMBIENT" target="alpha" value="0" />'

def mine(cls, t="SHORT_TEXT", sys_src="WATCH_BATTERY"):
    # Fnugs egen kilde først; findes den ikke (appen ikke installeret), bruges en kilde der altid findes på uret
    return f'<DefaultProviderPolicy defaultSystemProvider="{sys_src}" defaultSystemProviderType="{t}" primaryProvider="{P}{cls}" primaryProviderType="{t}" />'

def round_slot(sid, x, y, default, name):
    inner = f'''<PartImage x="0" y="0" width="92" height="92"><Image resource="slot_bg" /></PartImage>
                <PartText x="4" y="15" width="84" height="24"><Text align="CENTER" ellipsis="TRUE">{TXT(15, "#b3ffffff", "%s", ["[COMPLICATION.TITLE]"])}</Text></PartText>
                <PartText x="4" y="39" width="84" height="36"><Text align="CENTER" ellipsis="TRUE">{TXT(23, "#ffffffff", "%s", ["[COMPLICATION.TEXT]"])}</Text></PartText>'''
    return f'''        <ComplicationSlot x="{x}" y="{y}" width="92" height="92" slotId="{sid}" supportedTypes="SHORT_TEXT RANGED_VALUE EMPTY" isCustomizable="TRUE" displayName="{name}">
            {default}
            <BoundingOval x="0" y="0" width="92" height="92" />
            <Complication type="SHORT_TEXT">
                {inner}
            </Complication>
            <Complication type="RANGED_VALUE">
                {inner}
            </Complication>
        </ComplicationSlot>
'''

# Gradient-farver til målernes ringe (kun Plus/v2 – lægges på i make_watchface_full.py)
POD_GRAD = {
    "pris": "#ff6fe3a6 #ffffcf6b #ffff7a6b",   # billig → dyr
    "batt": "#ffff6b6b #ffffcf6b #ff6fe3a6",   # tom → fuld
    "skridt": "#ff5fd8c8 #ff8beab4 #ffd6ff9a",
}

def pod(sid, x, y, default, name, kind, types, icon, unit, arc_expr):
    """Rund måler: glasknap, ring der fylder op (glidende), levende ikon, tal og enhed."""
    def body(arc):
        ring = ""
        if arc:
            ring = f'''<PartDraw x="0" y="0" width="92" height="92" name="maal_{kind}">
                    {DIM}
                    <Arc centerX="46" centerY="46" width="80" height="80" startAngle="0" endAngle="0">
                        <Transform target="endAngle" value="{arc}"><Animation duration="0.9" interpolation="EASE_OUT" /></Transform>
                        <Stroke color="#ff8beab4" thickness="5" cap="ROUND" /><!--pod:{kind}-->
                    </Arc>
                </PartDraw>'''
        u = f'<PartText x="4" y="63" width="84" height="16"><Text align="CENTER"><Font family="SYNC_TO_DEVICE" size="11" weight="MEDIUM" color="#99ffffff">{unit}</Font></Text></PartText>' if unit else ""
        return f'''<PartImage x="0" y="0" width="92" height="92"><Image resource="pod_bg" /></PartImage>
                <PartDraw x="0" y="0" width="92" height="92">
                    <Arc centerX="46" centerY="46" width="80" height="80" startAngle="0" endAngle="360"><Stroke color="#1cffffff" thickness="5" /></Arc>
                </PartDraw>
                {ring}
                <PartAnimatedImage x="31" y="9" width="30" height="30">
                    {DIM}
                    <AnimatedImage resource="{icon}" format="WEBP" />
                    <AnimationController play="ON_VISIBLE" repeat="TRUE" delayRepeat="2" />
                </PartAnimatedImage>
                <PartText x="4" y="{37 if unit else 41}" width="84" height="28"><Text align="CENTER" ellipsis="TRUE">{TXT(22, "#ffffffff", "%s", ["[COMPLICATION.TEXT]"])}</Text></PartText>
                {u}'''
    comps = ""
    for t in types.split():
        if t == "EMPTY": continue
        a = arc_expr
        if t == "RANGED_VALUE" and arc_expr == "RANGED":
            a = "clamp(([COMPLICATION.RANGED_VALUE_VALUE] - [COMPLICATION.RANGED_VALUE_MIN]) / clamp([COMPLICATION.RANGED_VALUE_MAX] - [COMPLICATION.RANGED_VALUE_MIN], 1, 100000), 0, 1) * 360"
        elif arc_expr == "RANGED":
            a = None
        comps += f'''
            <Complication type="{t}">
                {body(a)}
            </Complication>'''
    return f'''        <ComplicationSlot x="{x}" y="{y}" width="92" height="92" slotId="{sid}" supportedTypes="{types}" isCustomizable="TRUE" displayName="{name}">
            {default}
            <BoundingOval x="0" y="0" width="92" height="92" />{comps}
        </ComplicationSlot>
'''

def long_slot(sid, x, y, w, h, size, default, name, accent):
    acc = f'<PartImage x="14" y="{(h - 26) // 2}" width="4" height="26"><Image resource="accent" /></PartImage>' if accent else ""
    return f'''        <ComplicationSlot x="{x}" y="{y}" width="{w}" height="{h}" slotId="{sid}" supportedTypes="LONG_TEXT SHORT_TEXT EMPTY" isCustomizable="TRUE" displayName="{name}">
            {default}
            <BoundingBox x="0" y="0" width="{w}" height="{h}" />
            <Complication type="LONG_TEXT">
                <PartImage x="0" y="0" width="{w}" height="{h}"><Image resource="pill_bg" /></PartImage>
                {acc}
                <PartText x="24" y="0" width="{w - 40}" height="{h}"><Text align="CENTER" ellipsis="TRUE">{TXT(size, "#ffffffff", "%s", ["[COMPLICATION.TEXT]"])}</Text></PartText>
            </Complication>
            <Complication type="SHORT_TEXT">
                <PartImage x="0" y="0" width="{w}" height="{h}"><Image resource="pill_bg" /></PartImage>
                <PartText x="16" y="0" width="{w - 32}" height="{h}"><Text align="CENTER" ellipsis="TRUE">{TXT(size, "#ffffffff", "%s %s", ["[COMPLICATION.TITLE]", "[COMPLICATION.TEXT]"])}</Text></PartText>
            </Complication>
        </ComplicationSlot>
'''

xml = f'''<?xml version="1.0" encoding="utf-8"?>
<!-- Fnug-urskiven (Watch Face Format v1). Genereret af tools/make_watchface_xml.py – ret dér, ikke her. -->
<WatchFace width="450" height="450">
    <Metadata key="CLOCK_TYPE" value="DIGITAL" />
    <Metadata key="PREVIEW_TIME" value="10:08:32" />
    <Scene backgroundColor="#ff07060d">
        <!-- Baggrund med glød og nordlys -->
        <PartImage x="0" y="0" width="450" height="450" name="bg">
            {DIM}
            <Image resource="fnug_bg" />
        </PartImage>
        <PartImage x="0" y="0" width="450" height="450" name="stjerner">
            <Variant mode="AMBIENT" target="alpha" value="0" />
            <Image resource="stars" />
        </PartImage>

        <!-- Ring: skridt mod dagens mål -->
        <PartDraw x="0" y="0" width="450" height="450" name="ring">
            <Arc centerX="225" centerY="225" width="426" height="426" startAngle="0" endAngle="360">
                <Stroke color="#16ffffff" thickness="6" />
            </Arc>
        </PartDraw>
        <PartDraw x="0" y="0" width="450" height="450" name="skridt">
            <Variant mode="AMBIENT" target="alpha" value="110" />
            <Arc centerX="225" centerY="225" width="426" height="426" startAngle="0" endAngle="0">
                <Transform target="endAngle" value="clamp([STEP_PERCENT], 0, 100) * 3.6" />
                <Stroke color="#ff8beab4" thickness="6" cap="ROUND" />
            </Arc>
        </PartDraw>
        <!-- Sekunder: en lille glødende prik der løber rundt -->
        <Group name="sekunder" x="0" y="0" width="450" height="450" pivotX="0.5" pivotY="0.5">
            {DIM}
            <Transform target="angle" value="[SECOND] * 6" />
            <PartImage x="211" y="-2" width="28" height="28"><Image resource="sec_dot" /></PartImage>
        </Group>

{long_slot(0, 75, 54, 300, 44, 18, mine("LineComplication", "LONG_TEXT", "NEXT_EVENT"), "Fnug siger", True)}
        <DigitalClock x="22" y="104" width="280" height="118">
            <TimeText x="0" y="0" width="280" height="118" format="hh:mm" align="CENTER" hourFormat="24">
                <Font family="SYNC_TO_DEVICE" size="100" weight="MEDIUM" color="#ffffffff" />
            </TimeText>
        </DigitalClock>
        <PartText x="22" y="218" width="280" height="34" name="dato">
            <Text align="CENTER" ellipsis="TRUE">
                {TXT(22, "#ccffffff", "%s %s. %s", ["[DAY_OF_WEEK_S]", "[DAY]", "[MONTH_S]"])}
            </Text>
        </PartText>

        <!-- Fnug i 3D: lever (stille i dvale). Tryk = snak med Fnug -->
        <PartAnimatedImage x="266" y="96" width="180" height="180" name="fnug_lever">
            <Launch target="dk.kronborg.fnug/dk.kronborg.fnug.wear.TalkActivity" />
            <AnimatedImage resource="fnug_idle" format="WEBP" />
            <AnimationController play="ON_VISIBLE" repeat="TRUE" delayRepeat="4" />
        </PartAnimatedImage>

        <!-- slot 8 / 6: nye id'er, så uret tager de nye standard-felter (strøm som måler, urets batteri) -->
{pod(8, 54, 270, mine("PriceComplication", "RANGED_VALUE"), "Strøm", "pris", "RANGED_VALUE SHORT_TEXT EMPTY", "ic_bolt", "øre", "RANGED")}
{pod(6, 179, 270, '<DefaultProviderPolicy defaultSystemProvider="WATCH_BATTERY" defaultSystemProviderType="SHORT_TEXT" />', "Urets batteri", "batt", "SHORT_TEXT RANGED_VALUE EMPTY", "ic_batt", "", "clamp([BATTERY_PERCENT], 0, 100) * 3.6")}
{pod(3, 304, 270, '<DefaultProviderPolicy defaultSystemProvider="STEP_COUNT" defaultSystemProviderType="SHORT_TEXT" />', "Skridt", "skridt", "SHORT_TEXT RANGED_VALUE EMPTY", "ic_shoe", "skridt", "clamp([STEP_PERCENT], 0, 100) * 3.6")}
        <!-- uret lader: lille pulserende lyn på batteri-måleren -->
        <Group name="lader" x="244" y="272" width="24" height="24">
            {DIM}
            <Condition>
                <Expressions><Expression name="lader">[BATTERY_IS_CHARGING]</Expression></Expressions>
                <Compare expression="lader">
                    <PartAnimatedImage x="0" y="0" width="24" height="24">
                        <AnimatedImage resource="ic_charge" format="WEBP" />
                        <AnimationController play="ON_VISIBLE" repeat="TRUE" />
                    </PartAnimatedImage>
                </Compare>
            </Condition>
        </Group>
{long_slot(4, 95, 374, 260, 38, 16, mine("NextComplication", "LONG_TEXT", "NEXT_EVENT"), "Næste aftale", False)}
    </Scene>
</WatchFace>
'''
if __name__ == "__main__":
    open(OUT, "w").write(xml)
    print("skrevet", OUT)
