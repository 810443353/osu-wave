package com.tohrumeow.osuwave.preview;

import java.net.*;
import java.util.regex.*;
import org.json.*;

final class MobileUpdate {
    private static final Pattern APK = Pattern.compile(
        "osu-wave-android-v([0-9]+(?:\\.[0-9]+){0,2}(?:-preview[0-9]+)?)-([1-9][0-9]{0,8})\\.apk");
    final int build;
    final String version, tag;
    String hash, name;
    long size;
    private MobileUpdate(int build, String version, String tag) {
        this.build=build;
        this.version=version;
        this.tag=tag;
    }

    static MobileUpdate newer(String name, String tag, int current) {
        Matcher m = APK.matcher(name);
        if (!m.matches() || !tag.matches("[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}")) return null;
        int build = Integer.parseInt(m.group(2));
        return build > current ? new MobileUpdate(build,m.group(1),tag) : null;
    }

    String url() { return "https://github.com/tohrumeow/osu-wave/releases/download/"+tag+"/"+name; }

    static MobileUpdate check(int current) throws Exception {
        URL url = new URL("https://api.github.com/repos/tohrumeow/osu-wave/releases?per_page=20");
        HttpURLConnection conn = (HttpURLConnection)url.openConnection();
        conn.setConnectTimeout(6000);
        conn.setReadTimeout(8000);
        conn.setInstanceFollowRedirects(false);
        conn.setRequestProperty("User-Agent","osu-wave-android");
        try {
            if (conn.getResponseCode()!=200) return null;
            JSONArray releases = new JSONArray(Maps.text(conn::getInputStream,4*Maps.MB));
            MobileUpdate best = null;
            for (int i=0;i<releases.length();i++) {
                JSONObject r = releases.getJSONObject(i);
                JSONArray files = r.optJSONArray("assets");
                if (r.optBoolean("draft",true) || r.optBoolean("prerelease",false) || files==null) continue;
                for (int j=0;j<files.length();j++) {
                    JSONObject file = files.getJSONObject(j);
                    if (!"uploaded".equals(file.optString("state"))) continue;
                    MobileUpdate next = newer(file.optString("name"),r.optString("tag_name"),current);
                    if (next==null || next.version.contains("-preview")) continue;
                    next.name=file.optString("name");
                    next.size=file.optLong("size");
                    next.hash=file.optString("digest");
                    if (next.size<1024 || next.size>512L*1024*1024 || !next.hash.matches("sha256:[a-f0-9]{64}")) continue;
                    if (!next.url().equals(file.optString("browser_download_url"))) continue;
                    best=next;
                    current=next.build;
                }
            }
            return best;
        } finally { conn.disconnect(); }
    }
}
