package com.tohrumeow.osuwave.preview;

import android.graphics.*;
import android.graphics.drawable.Drawable;

// Static mode marks use the same 24-unit geometry at any screen density.
final class ModeIcon extends Drawable {
    private final Paint brush=new Paint(Paint.ANTI_ALIAS_FLAG);
    private final int bit,side;
    ModeIcon(int bit,int color,int side){
        this.bit=bit;this.side=side;
        brush.setColor(color);brush.setStrokeCap(Paint.Cap.ROUND);
    }
    public int getIntrinsicWidth(){return side;}
    public int getIntrinsicHeight(){return side;}
    public void setAlpha(int value){brush.setAlpha(value);invalidateSelf();}
    public void setColorFilter(ColorFilter filter){brush.setColorFilter(filter);invalidateSelf();}
    public int getOpacity(){return PixelFormat.TRANSLUCENT;}
    public void draw(Canvas c){
        Rect r=getBounds();c.save();c.translate(r.left,r.top);c.scale(r.width()/24f,r.height()/24f);
        brush.setStyle(Paint.Style.FILL);
        if(bit==0){
            for(int i=0;i<4;i++){float x=2+i%2*11,y=2+i/2*11;c.drawRoundRect(x,y,x+9,y+9,2,2,brush);}
        }else{
            brush.setStyle(Paint.Style.STROKE);brush.setStrokeWidth(2.2f);
            c.drawCircle(12,12,10.6f,brush);
            if(bit==2){c.drawCircle(12,12,6.6f,brush);c.drawLine(12,6,12,18,brush);}
            if(bit==8){c.drawLine(7.5f,9,7.5f,15,brush);c.drawLine(12,6,12,18,brush);c.drawLine(16.5f,9,16.5f,15,brush);}
            brush.setStyle(Paint.Style.FILL);
            if(bit==1)c.drawCircle(12,12,6.8f,brush);
            if(bit==4){c.drawCircle(8,10,2,brush);c.drawCircle(16,10,2,brush);c.drawCircle(12,15.5f,2,brush);}
        }
        c.restore();
    }
}
