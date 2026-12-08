// Fnugs tøj – ÉN regel for både app og widget (workeren bestemmer, så de altid er enige).
// w = { code, temp, feels, is_day, rainProb }, hour = lokal time (0-23)
export function outfitFor(w, hour) {
  if (hour >= 21 || hour < 6) return { o: "night", w: "" };
  if (!w) return { o: "", w: "" };
  const c = Number(w.code ?? 3), t = Number(w.feels ?? w.temp ?? 10), day = w.is_day !== 0;
  const rain = (c >= 51 && c <= 67) || (c >= 80 && c <= 82) || c >= 95;
  const snow = (c >= 71 && c <= 77) || c === 85 || c === 86;
  if (snow) return { o: "winter", w: "snow" };
  if (rain) return { o: "rain", w: "rain" };
  if (t <= 3) return { o: "winter", w: "" };                    // følt temperatur (blæst tæller med)
  if (day && c <= 1 && Number(w.temp ?? 0) >= 13) return { o: "sun", w: "" };
  return { o: "", w: "" };
}
