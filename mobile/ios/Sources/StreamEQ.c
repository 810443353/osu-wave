#include "StreamEQ.h"
#include <math.h>
#include <stdint.h>
#include <string.h>

WaveCurve waveCurve(double rate, const double hz[WaveBands], const double db[WaveBands]) {
    WaveCurve curve = { .gain = 1 };
    if (!isfinite(rate) || rate <= 0) return curve;
    double peak = 0;
    for (unsigned i = 0; i < WaveBands; ++i) {
        if (!(hz[i] > 0 && hz[i] < rate / 2) || !isfinite(db[i]) || db[i] == 0) continue;
        // Peaking biquad, same 1.2 octave width and headroom as PlaybackMix.
        double gain = fmax(-9, fmin(9, db[i]));
        double a = pow(10, gain / 40);
        double w = 6.283185307179586 * hz[i] / rate;
        double sine = sin(w);
        double alpha = sine * sinh(fmin(4, 0.34657359027997265 * 1.2 * w / sine));
        double scale = 1 / (1 + alpha / a);
        double mid = -2 * cos(w) * scale;
        curve.peaks[curve.count++] = (WavePeak){
            (1 + alpha * a) * scale, mid, (1 - alpha * a) * scale,
            mid, (1 - alpha / a) * scale
        };
        peak = fmax(peak, gain);
    }
    curve.gain = pow(10, -peak / 20);
    return curve;
}

void waveEQStart(WaveStreamEQ *eq, double rate, WaveCurve curve) {
    *eq = (WaveStreamEQ){0};
    eq->active.curve = curve;
    eq->fadeFrames = (unsigned)fmax(1, fmin(4096, rate * 0.012));
}

void waveEQChange(WaveStreamEQ *eq, WaveCurve curve) {
    eq->next = (WaveBank){ .curve = curve };
    eq->remaining = eq->fadeFrames;
}

void waveEQReset(WaveStreamEQ *eq) {
    if (eq->remaining) eq->active.curve = eq->next.curve;
    eq->remaining = 0;
    memset(eq->active.delay, 0, sizeof(eq->active.delay));
}

static inline double filter(WaveBank *bank, unsigned ch, double x) {
    for (unsigned i = 0; i < bank->curve.count; ++i) {
        const WavePeak *p = &bank->curve.peaks[i];
        double *d = bank->delay[ch][i];
        double y = x * p->b0 + d[0];
        d[0] = x * p->b1 - y * p->a1 + d[1];
        d[1] = x * p->b2 - y * p->a2;
        x = y;
    }
    return x * bank->curve.gain;
}

void waveEQRender(WaveStreamEQ *eq, void *const data[], unsigned channels,
                  unsigned stride, size_t frames, bool floating) {
    if (!channels || channels > WaveMaxChannels || !stride) return;
    for (size_t frame = 0; frame < frames; ++frame) {
        if (!eq->remaining && !eq->active.curve.count) return; // bit-exact flat
        double blend = eq->remaining ? 1 - (double)eq->remaining / eq->fadeFrames : 0;
        size_t index = frame * stride;
        for (unsigned ch = 0; ch < channels; ++ch) {
            double x = floating ? ((float *)data[ch])[index] : ((int16_t *)data[ch])[index] / 32768.0;
            if (!isfinite(x)) x = 0;
            double y = filter(&eq->active, ch, x);
            if (eq->remaining) y += (filter(&eq->next, ch, x) - y) * blend;
            y = fmin(1, fmax(-1, y));
            if (floating) ((float *)data[ch])[index] = (float)y;
            else ((int16_t *)data[ch])[index] = (int16_t)lrint(fmin(32767, y * 32768));
        }
        if (eq->remaining && --eq->remaining == 0) eq->active = eq->next;
    }
}
