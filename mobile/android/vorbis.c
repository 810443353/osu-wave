#include <jni.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <vorbis/vorbisfile.h>

typedef struct {
    OggVorbis_File stream;
    const unsigned char *data;
    size_t left;
    char buffer[32768];
} Decoder;

static size_t read_bytes(void *ptr,size_t size,size_t count,void *opaque) {
    Decoder *d=opaque;
    if(!size)return 0;
    if(count>d->left/size)count=d->left/size;
    memcpy(ptr,d->data,size*count);
    d->data+=size*count;
    d->left-=size*count;
    return count;
}

JNIEXPORT jlong JNICALL Java_com_tohrumeow_osuwave_preview_VorbisAudio_open(
        JNIEnv *env,jclass cls,jobject input,jintArray format) {
    const unsigned char *data=(*env)->GetDirectBufferAddress(env,input);
    jlong size=(*env)->GetDirectBufferCapacity(env,input);
    if(!data || size<58 || size>128*1024*1024 || memcmp(data,"OggS",4) ||
       (*env)->GetArrayLength(env,format)<2)return 0;
    Decoder *d=calloc(1,sizeof *d);
    if(!d)return 0;
    d->data=data;d->left=(size_t)size;
    ov_callbacks callbacks={read_bytes,NULL,NULL,NULL};
    if(ov_open_callbacks(d,&d->stream,NULL,0,callbacks)<0){free(d);return 0;}
    vorbis_info *info=ov_info(&d->stream,-1);
    if(!info){ov_clear(&d->stream);free(d);return 0;}
    jint values[2]={info->channels,(int)info->rate};
    (*env)->SetIntArrayRegion(env,format,0,2,values);
    return (jlong)(intptr_t)d;
}

JNIEXPORT jint JNICALL Java_com_tohrumeow_osuwave_preview_VorbisAudio_read(
        JNIEnv *env,jclass cls,jlong handle,jobject input,jbyteArray output) {
    Decoder *d=(Decoder *)(intptr_t)handle;
    // input keeps the mapped source alive for this entire native call.
    if(!d||!input||(*env)->GetArrayLength(env,output)<sizeof d->buffer)return -1;
    int section=0,used=0;
    while(used<16384){
        long n=ov_read(&d->stream,d->buffer+used,sizeof(d->buffer)-used,0,2,1,&section);
        if(n<0||section!=0)return -1;
        if(!n)break;
        used+=(int)n;
    }
    if(used)(*env)->SetByteArrayRegion(env,output,0,used,(jbyte *)d->buffer);
    return used;
}

JNIEXPORT void JNICALL Java_com_tohrumeow_osuwave_preview_VorbisAudio_close(
        JNIEnv *env,jclass cls,jlong handle,jobject input) {
    Decoder *d=(Decoder *)(intptr_t)handle;
    if(d){ov_clear(&d->stream);free(d);}
}
