#pragma once

#include <stdbool.h>
#include <stddef.h>

enum { WaveBands = 7, WaveMaxChannels = 8 };

typedef struct {
    double b0, b1, b2, a1, a2;
} WavePeak;

typedef struct {
    WavePeak peaks[WaveBands];
    unsigned count;
    double gain;
} WaveCurve;

typedef struct {
    WaveCurve curve;
    double delay[WaveMaxChannels][WaveBands][2];
} WaveBank;

typedef struct {
    WaveBank active, next;
    unsigned remaining, fadeFrames;
} WaveStreamEQ;

// Build coefficients outside the render callback. Each tap owns its filter history.
WaveCurve waveCurve(double rate, const double hz[WaveBands], const double db[WaveBands]);
void waveEQStart(WaveStreamEQ *eq, double rate, WaveCurve curve);
void waveEQChange(WaveStreamEQ *eq, WaveCurve curve);
void waveEQReset(WaveStreamEQ *eq);
// Each pointer addresses one channel's first sample. Stride is measured in samples.
void waveEQRender(WaveStreamEQ *eq, void *const data[], unsigned channels,
                  unsigned stride, size_t frames, bool floating);
