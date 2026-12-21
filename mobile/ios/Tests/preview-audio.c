// Pipe a public osu! preview to stdin. No audio is written to disk.
#include "../Sources/ProfileAudio.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#ifdef _WIN32
#include <io.h>
#include <fcntl.h>
#endif
int main(void) {
#ifdef _WIN32
    _setmode(_fileno(stdin), _O_BINARY);
#endif
    static unsigned char data[4194304];
    size_t size=0;
    if (wave_preview(data,128,&size) || size) return 1;
    size_t n=fread(data,1,sizeof data,stdin);
    unsigned char *out=wave_preview(data,n,&size);
    if (!out || size<=44 || memcmp(out,"RIFF",4) || memcmp(out+8,"WAVEfmt ",8)) return 2;
    printf("Decoded %zu preview bytes into %zu WAV bytes, %u channels\n",n,size,out[22]);
    free(out);
    return 0;
}
