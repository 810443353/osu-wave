#include "ProfileAudio.h"
#include <stdlib.h>
#include <string.h>
#define STB_VORBIS_NO_STDIO
#define STB_VORBIS_NO_PUSHDATA_API
#define STB_VORBIS_NO_COMMENTS
#include "../Vorbis/stb_vorbis.inc"

static void put32(uint8_t *p, uint32_t value) {
    for (int i = 0; i < 4; ++i) p[i] = (uint8_t)(value >> (i*8));
}

uint8_t *wave_preview(const uint8_t *bytes, size_t count, size_t *written) {
    if (!written) return NULL;
    *written = 0;
    if (!bytes || count < 32 || count > 4*1024*1024 || memcmp(bytes,"OggS",4)) return NULL;
    stb_vorbis *v = stb_vorbis_open_memory(bytes,(int)count,NULL,NULL);
    if (!v) return NULL;
    stb_vorbis_info info = stb_vorbis_get_info(v);
    int channels = info.channels;
    unsigned rate = info.sample_rate;
    uint8_t *out = NULL;
    if ((channels != 1 && channels != 2) || rate < 8000 || rate > 48000) goto done;
    // Limit output independently of the duration reported by the stream.
    size_t maxBytes = 60 * rate * channels * 2;
    out = malloc(44 + maxBytes);
    if (!out) goto done;
    size_t used = 0;
    while (used < maxBytes) {
        int frames = stb_vorbis_get_samples_short_interleaved(v, channels,
            (short *)(out + 44 + used), (int)((maxBytes - used)/2));
        if (frames <= 0) break;
        used += (size_t)frames * channels * 2;
    }
    if (!used) { free(out); out = NULL; goto done; }
    memset(out,0,44);
    memcpy(out,"RIFF",4);
    put32(out+4,(uint32_t)used+36);
    memcpy(out+8,"WAVEfmt ",8);
    out[16]=16; out[20]=1; out[22]=(uint8_t)channels;
    put32(out+24,rate);
    put32(out+28,rate*channels*2);
    out[32]=(uint8_t)(2*channels); out[34]=16;
    memcpy(out+36,"data",4);
    put32(out+40,(uint32_t)used);
    *written = 44 + used;
done:
    stb_vorbis_close(v);
    return out;
}
