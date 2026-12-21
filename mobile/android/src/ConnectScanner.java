package com.tohrumeow.osuwave.preview;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.hardware.camera2.*;
import android.hardware.camera2.params.StreamConfigurationMap;
import android.media.Image;
import android.media.ImageReader;
import android.os.*;
import android.util.Size;
import android.view.*;
import android.widget.*;
import java.util.Arrays;
import static com.tohrumeow.osuwave.preview.Home.*;
import static com.tohrumeow.osuwave.preview.Words.t;

/** The preview and luma frames stay on the phone. No files or network requests. */
public final class ConnectScanner extends Activity implements TextureView.SurfaceTextureListener {
    static final int MANUAL=RESULT_FIRST_USER;
    private static final String CAMERA=android.Manifest.permission.CAMERA;
    private TextureView preview;
    private TextView hint;
    private CameraDevice camera;
    private Surface surface;
    private HandlerThread worker;
    private ImageReader reader;
    private Size size;
    private boolean resumed,asking;
    private int generation;

    @Override public void onCreate(Bundle bundle){
        super.onCreate(bundle);
        LinearLayout body=line(this,true);
        body.setGravity(Gravity.CENTER_HORIZONTAL);
        body.setBackgroundResource(getSharedPreferences("wave",0).getBoolean("vinylStyle",false)?
            R.drawable.vinyl_paper:R.drawable.classic_paper);
        int pad=dp(this,20);
        body.setOnApplyWindowInsetsListener((v,i)->{
            v.setPadding(pad+i.getSystemWindowInsetLeft(),Math.max(dp(this,30),i.getSystemWindowInsetTop()),
                pad+i.getSystemWindowInsetRight(),Math.max(dp(this,18),i.getSystemWindowInsetBottom()));return i;
        });
        LinearLayout bar=line(this,false);bar.setGravity(Gravity.CENTER_VERTICAL);
        ImageButton back=new ImageButton(this);
        back.setBackground(null);back.setImageResource(R.drawable.glyph_back);
        back.setColorFilter(WHITE);back.setScaleType(ImageView.ScaleType.FIT_CENTER);
        int edge=dp(this,12);back.setPadding(edge,edge,edge,edge);
        back.setContentDescription(t(R.string.back));back.setOnClickListener(v->finish());
        bar.addView(back,dp(this,48),dp(this,48));
        TextView title=text(this,t(R.string.scan_code),19,WHITE);
        title.setTypeface(face(this,true));title.setSingleLine(false);
        bar.addView(title,stretch());body.addView(bar,-1,-2);
        FrameLayout center=new FrameLayout(this);
        FrameLayout box=new FrameLayout(this);
        GradientDrawable border=bg(this,0xff121215,18);border.setStroke(dp(this,2),PINK);
        box.setBackground(border);box.setClipToOutline(true);
        preview=new TextureView(this);preview.setSurfaceTextureListener(this);
        box.addView(preview,-1,-1);
        center.addView(box,new FrameLayout.LayoutParams(1,1,Gravity.CENTER));
        center.addOnLayoutChangeListener((v,l,top,r,b,ol,ot,or,ob)->{
            int side=Math.max(1,Math.min(dp(this,420),Math.min(r-l,b-top)-dp(this,22)));
            if(box.getLayoutParams().width!=side)box.setLayoutParams(new FrameLayout.LayoutParams(side,side,Gravity.CENTER));
        });
        body.addView(center,new LinearLayout.LayoutParams(-1,0,1));
        hint=text(this,t(R.string.qr_point),14,MUTED);hint.setSingleLine(false);
        hint.setGravity(Gravity.CENTER);hint.setPadding(0,0,0,pad);
        body.addView(hint,-1,-2);
        TextView manual=text(this,t(R.string.qr_paste),15,WHITE);
        manual.setTypeface(face(this,true));manual.setBackground(bg(this,0x1eff80ab,13));
        manual.setGravity(Gravity.CENTER);manual.setMinHeight(dp(this,50));
        manual.setOnClickListener(v->{setResult(MANUAL);finish();});
        body.addView(manual,-1,-2);
        setContentView(body);
        if(checkSelfPermission(CAMERA)!=PackageManager.PERMISSION_GRANTED){
            asking=true;requestPermissions(new String[]{CAMERA},1);
        }
    }
    @Override public void onRequestPermissionsResult(int code,String[] names,int[] grants){
        super.onRequestPermissionsResult(code,names,grants);
        if(code==1){asking=false;startPreview();}
    }
    @Override protected void onResume(){super.onResume();resumed=true;startPreview();}
    @Override protected void onPause(){resumed=false;release();super.onPause();}
    public void onSurfaceTextureAvailable(SurfaceTexture s,int w,int h){startPreview();}
    public void onSurfaceTextureSizeChanged(SurfaceTexture s,int w,int h){if(worker==null)startPreview();else transform();}
    public void onSurfaceTextureUpdated(SurfaceTexture s){}
    public boolean onSurfaceTextureDestroyed(SurfaceTexture s){release();return true;}

    private void transform(){
        if(size==null)return;
        float half=preview.getWidth()/2f,aspect=size.getWidth()/(float)size.getHeight();
        Matrix m=new Matrix();
        m.setScale(1,aspect,half,half);
        int turn=getWindowManager().getDefaultDisplay().getRotation();
        m.postRotate(-90*turn,half,half);
        preview.setTransform(m);
    }
    private void release(){
        generation++;
        if(camera!=null){camera.close();camera=null;}
        if(surface!=null){surface.release();surface=null;}
        if(reader!=null){reader.close();reader=null;}
        if(worker!=null){worker.quitSafely();worker=null;}
    }
    private void unavailable(int id){
        if(id!=generation)return;
        release();hint.setText(t(R.string.qr_unavailable));
    }
    private void startPreview(){
        if(!resumed||asking||worker!=null||!preview.isAvailable()||preview.getWidth()<=1)return;
        int id=++generation;
        if(checkSelfPermission(CAMERA)!=PackageManager.PERMISSION_GRANTED){unavailable(id);return;}
        try{
            CameraManager manager=getSystemService(CameraManager.class);
            String chosen=null;
            for(String key:manager.getCameraIdList()){
                CameraCharacteristics info=manager.getCameraCharacteristics(key);
                if(chosen==null)chosen=key;
                if(Integer.valueOf(CameraCharacteristics.LENS_FACING_BACK).equals(info.get(CameraCharacteristics.LENS_FACING))){
                    chosen=key;break;
                }
            }
            if(chosen==null){unavailable(id);return;}
            CameraCharacteristics info=manager.getCameraCharacteristics(chosen);
            StreamConfigurationMap map=info.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
            java.util.List<Size> outputs=Arrays.asList(map.getOutputSizes(SurfaceTexture.class));
            size=null;
            for(Size candidate:map.getOutputSizes(ImageFormat.YUV_420_888)){
                if(candidate.getWidth()>1920||candidate.getHeight()>1080||!outputs.contains(candidate))continue;
                if(size==null||Math.abs(candidate.getWidth()-1280)<Math.abs(size.getWidth()-1280))size=candidate;
            }
            if(size==null){unavailable(id);return;}
            transform();
            SurfaceTexture texture=preview.getSurfaceTexture();
            texture.setDefaultBufferSize(size.getWidth(),size.getHeight());
            surface=new Surface(texture);
            reader=ImageReader.newInstance(size.getWidth(),size.getHeight(),ImageFormat.YUV_420_888,3);
            worker=new HandlerThread("ConnectQR");worker.start();
            reader.setOnImageAvailableListener(new Frames(id),new Handler(worker.getLooper()));
            hint.setText(t(R.string.qr_point));
            manager.openCamera(chosen,new CameraDevice.StateCallback(){
                public void onOpened(CameraDevice device){
                    if(id!=generation){device.close();return;}
                    camera=device;
                    try{
                        CaptureRequest.Builder request=device.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW);
                        Surface frames=reader.getSurface();
                        request.addTarget(surface);request.addTarget(frames);
                        int[] modes=info.get(CameraCharacteristics.CONTROL_AF_AVAILABLE_MODES);
                        if(modes!=null)for(int mode:modes)if(mode==CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_PICTURE)
                            request.set(CaptureRequest.CONTROL_AF_MODE,mode);
                        device.createCaptureSession(Arrays.asList(surface,frames),new CameraCaptureSession.StateCallback(){
                            public void onConfigured(CameraCaptureSession session){
                                if(id!=generation){session.close();return;}
                                try{session.setRepeatingRequest(request.build(),null,null);}
                                catch(Exception error){unavailable(id);}
                            }
                            public void onConfigureFailed(CameraCaptureSession session){unavailable(id);}
                        },null);
                    }catch(Exception error){unavailable(id);}
                }
                public void onError(CameraDevice device,int code){device.close();unavailable(id);}
                public void onDisconnected(CameraDevice device){device.close();unavailable(id);}
            },null);
        }catch(Exception error){unavailable(id);}
    }

    private final class Frames implements ImageReader.OnImageAvailableListener {
        final int id;
        long next;
        byte[] data;
        Frames(int generation){id=generation;}
        public void onImageAvailable(ImageReader source){
            int stride,width,height;
            try(Image image=source.acquireLatestImage()){
                if(image==null||SystemClock.elapsedRealtime()<next)return;
                next=SystemClock.elapsedRealtime()+160;
                Image.Plane y=image.getPlanes()[0];
                stride=y.getRowStride();width=image.getWidth();height=image.getHeight();
                java.nio.ByteBuffer buffer=y.getBuffer();
                if(data==null||data.length<stride*height)data=new byte[stride*height];
                buffer.get(data,0,Math.min(data.length,buffer.remaining()));
            }catch(IllegalStateException closed){return;}
            String link=ConnectQR.decode(data,stride,width,height);
            if(link==null)return;
            runOnUiThread(()->{
                if(id!=generation||isFinishing())return;
                setResult(RESULT_OK,new Intent().putExtra("SCAN_RESULT",link));finish();
            });
        }
    }
}
