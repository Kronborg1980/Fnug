"""Skriver urskiven (Watch Face Format v1). Kør: python3 tools/make_watchface_xml.py"""
import os
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../app/android/watchface/src/main/res/raw/watchface.xml")
P = "dk.kronborg.fnug/dk.kronborg.fnug.wear."
TXT = lambda size, color, tmpl, params, w="MEDIUM": f'<Font family="SYNC_TO_DEVICE" size="{size}" weight="{w}" color="{color}"><Template>{tmpl}{"".join(f"<Parameter expression=\"{p}\" />" for p in params)}</Template></Font>'
DIM = '<Variant mode="AMBIENT" target="alpha" value="0" />'

def mine(cls, t="SHORT_TEXT"):
    return f'<DefaultProviderPolicy defaultSystemProvider="EMPTY" defaultSystemProviderType="EMPTY" primaryProvider="{P}{cls}" primaryProviderType="{t}" />'

def round_slot(sid, x, y, default, name):
    inner = f'''<PartImage x="0" y="0" width="92" height="92"><Image resource="slot_bg" /></PartImage>
                <PartText x="4" y="15" width="84" height="24"><Text align="CENTER" ellipsis="TRUE">{TXT(15, "#b3ffffff", "%s", ["[COMPLICATION.TITLE]"])}</Text></PartText>
                <PartText x="4" y="39" width="84" height="36"><Text align="CENTER" ellipsis="TRUE">{TXT(23, "#ffffffff", "%s", ["[COMPLICATION.TEXT]"])}</Text></PartText>'''
    return f'''        <ComplicationSlot x="{x}" y="{y}" width="92" height="92" slotId="{sid}" supportedTypes="SHORT_TEXT RANGED_VALUE" isCustomizable="TRUE" displayName="{name}">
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

def long_slot(sid, x, y, w, h, size, default, name, accent):
    acc = f'<PartImage x="14" y="{(h - 26) // 2}" width="4" height="26"><Image resource="accent" /></PartImage>' if accent else ""
    return f'''        <ComplicationSlot x="{x}" y="{y}" width="{w}" height="{h}" slotId="{sid}" supportedTypes="LONG_TEXT SHORT_TEXT" isCustomizable="TRUE" displayName="{name}">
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
<WatchFace width="450" height="450" clipShape="CIRCLE">
    <Metadata key="CLOCK_TYPE" value="DIGITAL" />
    <Metadata key="PREVIEW_TIME" value="10:08:32" />
    <Scene backgroundColor="#ff07060d">
        <!-- Baggrund med glød og nordlys -->
        <PartImage x="0" y="0" width="450" height="450" name="bg">
            {DIM}
            <Image resource="fnug_bg" />
        </PartImage>
        <!-- Stjerner der flytter sig lidt, når du drejer håndleddet -->
        <Group name="stjerner" x="-10" y="-10" width="470" height="470">
            {DIM}
            <Gyro x="clamp([ACCELEROMETER_ANGLE_Y], -30, 30) * 0.25" y="clamp([ACCELEROMETER_ANGLE_X], -30, 30) * 0.25" />
            <PartImage x="0" y="0" width="470" height="470"><Image resource="stars" /></PartImage>
        </Group>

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
                <Stroke color="#ff8beab4" thickness="6" cap="ROUND">
                    <SweepGradient centerX="225" centerY="225" startAngle="0" endAngle="360" colors="#ff7fe0b8 #ffffc09a #ffff9ab0" positions="0 0.5 1" />
                </Stroke>
            </Arc>
        </PartDraw>
        <!-- Sekunder: en lille glødende prik der løber rundt -->
        <Group name="sekunder" x="0" y="0" width="450" height="450" pivotX="0.5" pivotY="0.5">
            {DIM}
            <Transform target="angle" value="[SECOND] * 6" />
            <PartImage x="211" y="-2" width="28" height="28"><Image resource="sec_dot" /></PartImage>
        </Group>

{long_slot(0, 75, 54, 300, 44, 18, mine("LineComplication", "LONG_TEXT"), "Fnug siger", True)}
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

        <!-- Fnug i 3D: lever, og lægger sig lidt med håndleddet. Sover i dvaletilstand. -->
        <Group name="fnug" x="266" y="96" width="180" height="180" pivotX="0.5" pivotY="1">
            <Gyro x="clamp([ACCELEROMETER_ANGLE_Y], -30, 30) * -0.2" angle="clamp([ACCELEROMETER_ANGLE_Y], -30, 30) * 0.15" />
            <PartAnimatedImage x="0" y="0" width="180" height="180" name="fnug_lever">
                {DIM}
                <AnimatedImage resource="fnug_idle" format="WEBP" />
                <AnimationController play="ON_VISIBLE TAP" repeat="TRUE" delayRepeat="4" />
            </PartAnimatedImage>
            <PartImage x="0" y="0" width="180" height="180" name="fnug_sover" alpha="0">
                <Variant mode="AMBIENT" target="alpha" value="170" />
                <Image resource="fnug_sleep" />
            </PartImage>
        </Group>

{round_slot(1, 54, 270, mine("PriceComplication"), "Strøm")}
{round_slot(2, 179, 270, mine("BatteryComplication"), "Husbatteri")}
{round_slot(3, 304, 270, '<DefaultProviderPolicy defaultSystemProvider="STEP_COUNT" defaultSystemProviderType="SHORT_TEXT" />', "Skridt")}
{long_slot(4, 95, 374, 260, 38, 16, mine("NextComplication", "LONG_TEXT"), "Næste aftale", False)}
    </Scene>
</WatchFace>
'''
open(OUT, "w").write(xml)
print("skrevet", OUT)
