"""Den fulde Fnug-urskive (Watch Face Format v2). Bygger videre på den stabile udgave.

  python3 tools/make_watchface_full.py

Nyt i forhold til "stabil":
  - Vejret (uret henter det selv): ikon + temperatur ved datoen
  - Fnugs tøj følger vejret (vinter/regn/sol), han sover om natten og jubler, når skridt-målet er nået
  - Tryk: uret → alarmer, dato/vejr → kalender, Fnug → Fnug-appen
  - Stjerner og Fnug flytter sig lidt med håndleddet, farveovergang i skridt-ringen
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from make_watchface_xml import xml, TXT, DIM, BASE, POD_GRAD  # noqa: E402

LAUNCH_APP = '<Launch target="dk.kronborg.fnug/dk.kronborg.fnug.wear.TalkActivity" />'  # tryk på Fnug = snak med ham


def anim(name):
    return f'''<PartAnimatedImage x="0" y="0" width="180" height="180" name="fnug_{name}">
                        {LAUNCH_APP}
                        {DIM}
                        <AnimatedImage resource="fnug_o_{name}" format="WEBP" />
                        <AnimationController play="ON_VISIBLE" repeat="TRUE" delayRepeat="{2 if name == "happy" else 4}" />
                    </PartAnimatedImage>'''


# Hvilken Fnug: nat → sover; skridt-mål nået → jubler; ellers efter vejret
FNUG_LOGIC = f'''<Condition>
                <Expressions>
                    <Expression name="nat">[HOUR_0_23] &gt;= 22 || [HOUR_0_23] &lt; 6</Expression>
                    <Expression name="maal">[STEP_PERCENT] &gt;= 100</Expression>
                    <Expression name="sne">([WEATHER.IS_AVAILABLE] &amp;&amp; ([WEATHER.CONDITION] == 5 || [WEATHER.CONDITION] == 7 || [WEATHER.CONDITION] == 10 || [WEATHER.CONDITION] == 11 || [WEATHER.TEMPERATURE] &lt;= 3)) || (![WEATHER.IS_AVAILABLE] &amp;&amp; ([MONTH] == 12 || [MONTH] &lt;= 2))</Expression>
                    <Expression name="regn">[WEATHER.IS_AVAILABLE] &amp;&amp; ([WEATHER.CONDITION] == 4 || [WEATHER.CONDITION] == 6 || [WEATHER.CONDITION] == 9 || [WEATHER.CONDITION] == 12)</Expression>
                    <Expression name="sol">[WEATHER.IS_AVAILABLE] &amp;&amp; ([WEATHER.CONDITION] == 1 || [WEATHER.CONDITION] == 8) &amp;&amp; [WEATHER.TEMPERATURE] &gt;= 13</Expression>
                </Expressions>
                <Compare expression="nat">{anim("night")}</Compare>
                <Compare expression="maal">{anim("happy")}</Compare>
                <Compare expression="sne">{anim("winter")}</Compare>
                <Compare expression="regn">{anim("rain")}</Compare>
                <Compare expression="sol">{anim("sun")}</Compare>
                <Default>{anim("base")}</Default>
            </Condition>'''

# WEATHER.CONDITION: 0 ukendt, 1 klart, 2 skyet, 3 tåge, 4 kraftig regn, 5 kraftig sne, 6 regn, 7 sne, 8 sol,
# 9 torden, 10 slud, 11 let sne, 12 let regn, 13 dis, 14 let skyet, 15 blæst
WX_ICONS = [("sun", [1, 8]), ("partly", [14]), ("fog", [3, 13]), ("rain", [4, 6, 12]), ("snow", [5, 7, 10, 11]), ("thunder", [9])]
WX_EXPR = "".join(f'<Expression name="w_{n}">{" || ".join(f"[WEATHER.CONDITION] == {c}" for c in cs)}</Expression>' for n, cs in WX_ICONS)
WX_CMP = "".join(f'<Compare expression="w_{n}"><PartImage x="0" y="0" width="30" height="30" name="ikon_{n}"><Image resource="wx_{n}" /></PartImage></Compare>' for n, _ in WX_ICONS)

WEATHER = f'''
        <!-- Vejret fra Fnug (samme som telefonen) – uret har ikke altid sit eget vejr -->
        <ComplicationSlot x="210" y="218" width="96" height="36" slotId="5" supportedTypes="SHORT_TEXT EMPTY" isCustomizable="TRUE" displayName="Vejr">
            <DefaultProviderPolicy defaultSystemProvider="EMPTY" defaultSystemProviderType="EMPTY" primaryProvider="dk.kronborg.fnug/dk.kronborg.fnug.wear.WeatherComplication" primaryProviderType="SHORT_TEXT" />
            <BoundingBox x="0" y="0" width="96" height="36" />
            <Complication type="SHORT_TEXT">
                <PartText x="0" y="0" width="96" height="36" name="vejr_tekst"><Text align="START" ellipsis="TRUE">{TXT(22, "#e6ffffff", "%s %s", ["[COMPLICATION.TITLE]", "[COMPLICATION.TEXT]"])}</Text></PartText>
            </Complication>
        </ComplicationSlot>
'''



def must(old, new, s):
    assert old in s, old[:80]
    return s.replace(old, new, 1)


full = xml.replace("Watch Face Format v1). Genereret af tools/make_watchface_xml.py", "Watch Face Format v2). Genereret af tools/make_watchface_full.py")
# stjerner med parallakse
full = must('''        <PartImage x="0" y="0" width="450" height="450" name="stjerner">
            <Variant mode="AMBIENT" target="alpha" value="0" />
            <Image resource="stars" />
        </PartImage>''', f'''        <Group name="stjerner" x="0" y="0" width="450" height="450">
            {DIM}
            <Gyro x="clamp([ACCELEROMETER_ANGLE_Y], -30, 30) * 0.25" y="clamp([ACCELEROMETER_ANGLE_X], -30, 30) * 0.25" />
            <PartImage x="0" y="0" width="450" height="450"><Image resource="stars" /></PartImage>
        </Group>''', full)
# farveovergang i skridt-ringen
full = must('<Stroke color="#ff8beab4" thickness="6" cap="ROUND" />', '''<Stroke color="#ff8beab4" thickness="6" cap="ROUND">
                    <SweepGradient centerX="225" centerY="225" startAngle="0" endAngle="360" colors="#ff7fe0b8 #ffffc09a #ffff9ab0" positions="0 0.5 1" />
                </Stroke>''', full)
# farveovergang i målernes ringe (strøm grøn→rød, batteri rød→grøn, skridt mint)
for kind, cols in POD_GRAD.items():
    full = full.replace(f'<Stroke color="#ff8beab4" thickness="5" cap="ROUND" /><!--pod:{kind}-->', f'''<Stroke color="#ff8beab4" thickness="5" cap="ROUND">
                            <SweepGradient centerX="46" centerY="46" startAngle="0" endAngle="360" colors="{cols}" positions="0 0.5 1" />
                        </Stroke>''')
assert "<!--pod:" not in full
# tryk på tiden → alarmer
full = must('        <DigitalClock x="22" y="104" width="280" height="118">', '''        <Group name="tid" x="22" y="104" width="280" height="118">
            <Launch target="ALARM" />
            <DigitalClock x="0" y="0" width="280" height="118">''', full)
full = must('''        </DigitalClock>
''', '''            </DigitalClock>
        </Group>
''', full)
# dato (smallere, plads til vejret) → kalender
full = must('<PartText x="22" y="218" width="280" height="34" name="dato">', '<PartText x="22" y="218" width="190" height="34" name="dato">\n            <Launch target="CALENDAR" />', full)
# Fnug: tøj efter vejret, nat, jubel – og tryk åbner Fnug-appen
a = full.index('        <!-- Fnug i 3D')
b = full.index('</PartAnimatedImage>', a) + len('</PartAnimatedImage>')
full = full[:a] + WEATHER + f'''        <!-- Fnug i 3D: tøj efter vejret, sover om natten, jubler ved skridt-mål. Tryk = snak med Fnug -->
        <Group name="fnug" x="266" y="96" width="180" height="180" pivotX="0.5" pivotY="1">
            <Gyro x="clamp([ACCELEROMETER_ANGLE_Y], -30, 30) * -0.2" angle="clamp([ACCELEROMETER_ANGLE_Y], -30, 30) * 0.15" />
            {FNUG_LOGIC}
            <PartImage x="0" y="0" width="180" height="180" name="fnug_sover" alpha="0">
                <Variant mode="AMBIENT" target="alpha" value="170" />
                <Image resource="fnug_sleep" />
            </PartImage>
        </Group>''' + full[b:]

if __name__ == "__main__":
    out = os.path.join(BASE, "fuld/res/raw/watchface.xml")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    open(out, "w").write(full)
    print("skrevet", out)
