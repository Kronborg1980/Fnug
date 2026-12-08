package dk.kronborg.fnug;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.provider.CallLog;
import android.provider.ContactsContract;
import android.provider.Telephony;
import java.util.HashMap;
import java.util.Map;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;

/** Læser de seneste opkald og SMS'er på telefonen (kun læsning). Koder fra bank/MitID skjules, før noget forlader telefonen. */
public class PhoneData {
    // SMS'er der ligner koder/sikkerhed: hele teksten skjules
    static final Pattern CODE_MSG = Pattern.compile("(?i)(kode|code|mitid|nemid|otp|engangs|verif|bekræft|confirm|password|adgangs|pin\\b|login|2fa|sikkerhed|security)");
    static final Pattern DIGITS = Pattern.compile("\\b\\d[\\d -]{3,}\\d\\b");

    static boolean has(Context ctx, String perm) { return ctx.checkSelfPermission(perm) == PackageManager.PERMISSION_GRANTED; }

    static String mask(String body) {
        if (body == null) return "";
        if (CODE_MSG.matcher(body).find()) return "[kode/sikkerhedsbesked skjult]";
        String s = DIGITS.matcher(body).replaceAll("•••"); // fx kontonumre, kortnumre
        return s.length() > 220 ? s.substring(0, 220) + "…" : s;
    }

    static Map<String, String> nameCache = new HashMap<>();
    static String contactName(Context ctx, String number) {
        if (number == null || number.isEmpty() || !has(ctx, Manifest.permission.READ_CONTACTS)) return null;
        if (nameCache.containsKey(number)) return nameCache.get(number);
        String name = null;
        try (Cursor c = ctx.getContentResolver().query(Uri.withAppendedPath(ContactsContract.PhoneLookup.CONTENT_FILTER_URI, Uri.encode(number)),
                new String[]{ContactsContract.PhoneLookup.DISPLAY_NAME}, null, null, null)) {
            if (c != null && c.moveToFirst()) name = c.getString(0);
        } catch (Exception ignored) { }
        nameCache.put(number, name);
        return name;
    }

    static JSONArray calls(Context ctx, int limit, long sinceMs) {
        JSONArray out = new JSONArray();
        if (!has(ctx, Manifest.permission.READ_CALL_LOG)) return out;
        try (Cursor c = ctx.getContentResolver().query(CallLog.Calls.CONTENT_URI,
                new String[]{CallLog.Calls.NUMBER, CallLog.Calls.CACHED_NAME, CallLog.Calls.TYPE, CallLog.Calls.DATE, CallLog.Calls.DURATION, CallLog.Calls.NEW},
                CallLog.Calls.DATE + ">?", new String[]{String.valueOf(sinceMs)}, CallLog.Calls.DATE + " DESC")) {
            while (c != null && c.moveToNext() && out.length() < limit) {
                String num = c.getString(0), name = c.getString(1);
                if (name == null || name.isEmpty()) name = contactName(ctx, num);
                int t = c.getInt(2);
                String type = t == CallLog.Calls.MISSED_TYPE ? "ubesvaret" : t == CallLog.Calls.INCOMING_TYPE ? "indgående" : t == CallLog.Calls.OUTGOING_TYPE ? "udgående" : t == CallLog.Calls.REJECTED_TYPE ? "afvist" : "andet";
                out.put(new JSONObject().put("name", name == null ? "" : name).put("number", num == null ? "" : num)
                    .put("type", type).put("at", c.getLong(3)).put("sec", c.getLong(4)).put("new", c.getInt(5) == 1));
            }
        } catch (Exception ignored) { }
        return out;
    }

    static JSONArray sms(Context ctx, int limit, long sinceMs) {
        JSONArray out = new JSONArray();
        if (!has(ctx, Manifest.permission.READ_SMS)) return out;
        try (Cursor c = ctx.getContentResolver().query(Telephony.Sms.CONTENT_URI,
                new String[]{Telephony.Sms.ADDRESS, Telephony.Sms.BODY, Telephony.Sms.DATE, Telephony.Sms.TYPE, Telephony.Sms.READ},
                Telephony.Sms.DATE + ">?", new String[]{String.valueOf(sinceMs)}, Telephony.Sms.DATE + " DESC")) {
            while (c != null && c.moveToNext() && out.length() < limit) {
                String addr = c.getString(0), name = contactName(ctx, addr);
                boolean mine = c.getInt(3) == Telephony.Sms.MESSAGE_TYPE_SENT;
                out.put(new JSONObject().put("from", mine ? "mig" : (name != null ? name : addr == null ? "" : addr)).put("to", mine ? (name != null ? name : addr) : "mig")
                    .put("text", mask(c.getString(1))).put("at", c.getLong(2)).put("read", c.getInt(4) == 1));
            }
        } catch (Exception ignored) { }
        return out;
    }

    static int missedToday(Context ctx) {
        if (!has(ctx, Manifest.permission.READ_CALL_LOG)) return 0;
        java.util.Calendar cal = java.util.Calendar.getInstance();
        cal.set(java.util.Calendar.HOUR_OF_DAY, 0); cal.set(java.util.Calendar.MINUTE, 0); cal.set(java.util.Calendar.SECOND, 0);
        try (Cursor c = ctx.getContentResolver().query(CallLog.Calls.CONTENT_URI, new String[]{CallLog.Calls._ID},
                CallLog.Calls.TYPE + "=? AND " + CallLog.Calls.NEW + "=1 AND " + CallLog.Calls.DATE + ">?",
                new String[]{String.valueOf(CallLog.Calls.MISSED_TYPE), String.valueOf(cal.getTimeInMillis())}, null)) {
            return c == null ? 0 : c.getCount();
        } catch (Exception e) { return 0; }
    }

    /** Lille øjebliksbillede til Fnugs AI (sendes med en chat-besked, gemmes ikke på serveren) */
    static JSONObject snapshot(Context ctx) {
        JSONObject o = new JSONObject();
        long now = System.currentTimeMillis();
        try {
            if (has(ctx, Manifest.permission.READ_CALL_LOG)) o.put("calls", calls(ctx, 25, now - 7L * 86400000));
            if (has(ctx, Manifest.permission.READ_SMS)) o.put("sms", sms(ctx, 30, now - 7L * 86400000));
        } catch (Exception ignored) { }
        return o;
    }
}
