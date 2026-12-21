#include "../Sources/StreamEQ.h"
#include <assert.h>
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static const double bands[] = {60,150,400,1000,2500,6000,12000};
static const double flat[WaveBands] = {0};
static const double bass[WaveBands] = {5,4,1};

static double gainAt(double rate, const double db[], double frequency) {
    WaveStreamEQ eq;
    waveEQStart(&eq, rate, waveCurve(rate, bands, db));
    double input = 0, output = 0;
    for (int b = 0; b < 200; ++b) {
        float left[256], right[256] = {0};
        for (int i = 0; i < 256; ++i) {
            left[i] = (float)(0.125 * sin(6.283185307179586 * frequency * (b*256+i) / rate));
            if (b >= 100) input += left[i]*left[i];
        }
        void *buffers[] = {left, right};
        waveEQRender(&eq, buffers, 2, 1, 256, true);
        for (int i = 0; i < 256; ++i) {
            assert(right[i] == 0 && isfinite(left[i]) && fabs(left[i]) <= 1);
            if (b >= 100) output += left[i]*left[i];
        }
    }
    return 10 * log10(output / input);
}

int main(void) {
    const double rates[] = {8000, 22050, 44100, 48000, 96000};
    for (unsigned r = 0; r < sizeof(rates)/sizeof(rates[0]); ++r) {
        double rate = rates[r];
        double boost = gainAt(rate, bass, 60) - gainAt(rate, bass, 1000);
        printf("%.0f Hz: bass vs 1 kHz %+.2f dB\n", rate, boost);
        assert(boost > 4.5 && boost < 6.5);
        assert(gainAt(rate, flat, 400) == 0);
        for (unsigned band = 0; band < WaveBands; ++band) {
            double cut[WaveBands] = {0};
            cut[band] = -9;
            if (bands[band] >= rate/2) {
                assert(!waveCurve(rate, bands, cut).count);
            } else {
                assert(fabs(gainAt(rate, cut, bands[band]) + 9) < 0.05);
            }
        }
    }
    WaveStreamEQ eq;
    int16_t pcm[4096] = {0}, original[4096];
    for (int i = 0; i < 2048; ++i) pcm[2*i] = (i%2) ? INT16_MAX : INT16_MIN;
    memcpy(original, pcm, sizeof(pcm));
    void *stereo[] = {pcm, pcm+1};
    waveEQStart(&eq, 48000, waveCurve(48000, bands, flat));
    waveEQRender(&eq, stereo, 2, 2, 2048, false);
    assert(!memcmp(original,pcm,sizeof(pcm)));
    waveEQChange(&eq, waveCurve(48000, bands, bass));
    waveEQRender(&eq, stereo, 2, 2, 128, false);
    assert(eq.remaining && pcm[0] == original[0] && pcm[254] != original[254]);
    waveEQRender(&eq, stereo, 2, 2, 2048, false);
    assert(!eq.remaining && abs((int)pcm[4094]) < 20000);
    for (int i = 1; i < 4096; i += 2) assert(pcm[i] == 0);
    waveEQReset(&eq);
    memset(pcm,0,sizeof(pcm));
    waveEQRender(&eq, stereo, 2, 2, 2048, false);
    for (int i = 0; i < 4096; ++i) assert(!pcm[i]);
    waveEQChange(&eq, waveCurve(48000, bands, flat));
    waveEQRender(&eq, stereo, 2, 2, 2048, false);
    memcpy(pcm,original,sizeof(pcm));
    waveEQRender(&eq, stereo, 2, 2, 2048, false);
    assert(!memcmp(original,pcm,sizeof(pcm)));
    puts("PASS flat, bass, seven bands, channel isolation, PCM16, smooth change and seek reset");
    return 0;
}
