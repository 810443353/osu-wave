package com.tohrumeow.osuwave.preview;

import com.google.zxing.BinaryBitmap;
import com.google.zxing.DecodeHintType;
import java.util.Collections;
import com.google.zxing.PlanarYUVLuminanceSource;
import com.google.zxing.ReaderException;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.qrcode.QRCodeReader;

// Only the Y plane is used. A decoded link still goes through ConnectLink's
// private LAN and certificate checks, and consent on the desktop.
final class ConnectQR {
    static String decode(byte[] data,int stride,int width,int height){
        try{
            PlanarYUVLuminanceSource frame=new PlanarYUVLuminanceSource(data,stride,height,0,0,width,height,false);
            BinaryBitmap bitmap=new BinaryBitmap(new HybridBinarizer(frame));
            QRCodeReader reader=new QRCodeReader();
            String link;
            try{
                link=reader.decode(bitmap,Collections.singletonMap(DecodeHintType.TRY_HARDER,Boolean.TRUE)).getText();
            }catch(ReaderException missed){
                // A clean, tightly framed code can still contain a false finder pattern.
                link=reader.decode(bitmap,Collections.singletonMap(DecodeHintType.PURE_BARCODE,Boolean.TRUE)).getText();
            }
            return link.startsWith("osuwave://connect/")&&link.length()<=190?link:null;
        }catch(ReaderException|IllegalArgumentException invalid){return null;}
    }
}
