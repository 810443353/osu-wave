package com.tohrumeow.osuwave.preview;

import android.content.*;
import android.content.pm.PackageInstaller;

public final class InstallResult extends BroadcastReceiver {
    @Override public void onReceive(Context context,Intent result){
        Library app=(Library)context.getApplicationContext();
        int status=result.getIntExtra(PackageInstaller.EXTRA_STATUS,PackageInstaller.STATUS_FAILURE);
        if(status==PackageInstaller.STATUS_PENDING_USER_ACTION){
            try{
                Intent confirm=result.getParcelableExtra(Intent.EXTRA_INTENT);
                context.startActivity(confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                return;
            }catch(RuntimeException error){
                int id=result.getIntExtra(PackageInstaller.EXTRA_SESSION_ID,-1);
                try{context.getPackageManager().getPackageInstaller().abandonSession(id);}catch(RuntimeException ignored){}
            }
        }
        if(status==PackageInstaller.STATUS_SUCCESS)app.update=null;
        app.installer.finish(status!=PackageInstaller.STATUS_SUCCESS && status!=PackageInstaller.STATUS_FAILURE_ABORTED);
    }
}
