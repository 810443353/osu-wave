package com.tohrumeow.osuwave.preview;

import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

final class TrackSearch {
    private static final Map<String,String> KANA = new HashMap<>();
    static {
        String kana = "あいうえおぁぃぅぇぉかきくけこがぎぐげごさしすせそざじずぜぞ"
            + "たちつてとだぢづでどなにぬねのはひふへほばびぶべぼぱぴぷぺぽ"
            + "まみむめもやゆよゃゅょらりるれろわゐゑをんゔゎゕゖ";
        String[] roman = ("a i u e o a i u e o ka ki ku ke ko ga gi gu ge go sa shi su se so za ji zu ze zo "
            + "ta chi tsu te to da ji zu de do na ni nu ne no ha hi fu he ho ba bi bu be bo pa pi pu pe po "
            + "ma mi mu me mo ya yu yo ya yu yo ra ri ru re ro wa i e o n vu wa ka ke").split(" ");
        for(int i=0;i<kana.length();i++)KANA.put(kana.substring(i,i+1),roman[i]);
        String bases="きしちにひみりぎじびぴ";
        String[] prefixes="ky sh ch ny hy my ry gy j by py".split(" ");
        for(int i=0;i<bases.length();i++)for(int j=0;j<3;j++)
            KANA.put(""+bases.charAt(i)+"ゃゅょ".charAt(j),prefixes[i]+"auo".charAt(j));
        String[] pairs="ふぁ ふぃ ふぇ ふぉ てぃ でぃ うぃ うぇ うぉ ゔぁ ゔぃ ゔぇ ゔぉ".split(" ");
        String[] sounds="fa fi fe fo ti di wi we wo va vi ve vo".split(" ");
        for(int i=0;i<pairs.length;i++)KANA.put(pairs[i],sounds[i]);
    }

    static boolean hasNonAscii(String s){
        if(s!=null)for(int i=0;i<s.length();i++)if(s.charAt(i)>127)return true;
        return false;
    }

    static String kanaToRomaji(String input){
        if(input==null)return "";
        char[] chars=input.toCharArray();
        for(int i=0;i<chars.length;i++)if(chars[i]>='ァ'&&chars[i]<='ヶ')chars[i]-=0x60;
        StringBuilder out=new StringBuilder();
        boolean doubleNext=false;
        char vowel=0;
        for(int i=0;i<chars.length;i++){
            char c=chars[i];
            if(c=='っ'){doubleNext=true;continue;}
            if(c=='ー'&&vowel!=0){out.append(vowel);continue;}
            String sound=i+1<chars.length?KANA.get(new String(chars,i,2)):null;
            if(sound!=null)i++;
            else sound=KANA.get(String.valueOf(c));
            vowel=0;
            if(sound==null)out.append(c);
            else{
                if(doubleNext&&"aeiou".indexOf(sound.charAt(0))<0)
                    out.append(sound.startsWith("ch")?'t':sound.charAt(0));
                out.append(sound);
                char last=sound.charAt(sound.length()-1);
                if("aeiou".indexOf(last)>=0)vowel=last;
            }
            doubleNext=false;
        }
        return out.toString();
    }

    static String foldRomaji(String s){
        return s.toLowerCase(Locale.ROOT)
            .replace("sha","sya").replace("shu","syu").replace("sho","syo")
            .replace("cha","tya").replace("chu","tyu").replace("cho","tyo")
            .replace("jya","zya").replace("jyu","zyu").replace("jyo","zyo")
            .replace("ja","zya").replace("ju","zyu").replace("jo","zyo")
            .replace("shi","si").replace("chi","ti").replace("tsu","tu")
            .replace("fu","hu").replace("ji","zi").replace("di","zi")
            .replace("ou","o").replace("oo","o").replace("uu","u").replace("nn","n");
    }

    private static String compact(String s){
        StringBuilder out=new StringBuilder();
        for(int i=0;i<s.length();){
            int ch=s.codePointAt(i);
            if(Character.isLetterOrDigit(ch))out.appendCodePoint(ch);
            i+=Character.charCount(ch);
        }
        return out.toString();
    }

    private static void append(StringBuilder text,Maps.Track t){
        text.append(t.title).append(' ').append(t.artist).append(' ')
            .append(t.titleRoman).append(' ').append(t.artistRoman).append(' ');
        if(hasNonAscii(t.title))text.append(kanaToRomaji(t.title)).append(' ');
        if(hasNonAscii(t.artist))text.append(kanaToRomaji(t.artist)).append(' ');
    }

    static boolean matches(Maps.Track row,Maps.Track local,String rawQuery){
        if(rawQuery==null||rawQuery.trim().isEmpty())return true;
        StringBuilder text=new StringBuilder();
        append(text,row);
        if(local!=null&&local!=row)append(text,local);
        String raw=text.toString().toLowerCase(Locale.ROOT);
        String joined=null,folded=null;
        for(String token:rawQuery.trim().toLowerCase(Locale.ROOT).split("\\s+")){
            if(raw.contains(token))continue;
            String key=compact(token);
            if(key.isEmpty())return false;
            if(joined==null)joined=compact(raw);
            if(joined.contains(key))continue;
            if(folded==null)folded=foldRomaji(raw)+" "+foldRomaji(joined);
            if(!folded.contains(foldRomaji(key)))return false;
        }
        return true;
    }
}
