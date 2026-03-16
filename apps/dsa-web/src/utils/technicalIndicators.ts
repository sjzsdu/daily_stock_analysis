/**
 * Technical Indicators Calculation Utilities
 * Supports: MACD, KDJ, RSI, BOLL (Bollinger Bands)
 */

import type { KLineData } from '../api/stocks';

// ============ Types ============

export interface MACDResult {
  dif: number[];
  dea: number[];
  bar: number[];
}

export interface KDJResult {
  k: number[];
  d: number[];
  j: number[];
}

export interface RSIResult {
  rsi: number[];
}

export interface BOLLResult {
  upper: number[];
  middle: number[];
  lower: number[];
}

export interface VolumeResult {
  volume: number[];
  ma5: number[];
  ma10: number[];
}

export interface TechnicalIndicators {
  macd: MACDResult;
  kdj: KDJResult;
  rsi: RSIResult;
  boll: BOLLResult;
  volume: VolumeResult;
}

// ============ Utility Functions ============

/**
 * Calculate Exponential Moving Average (EMA)
 */
function calculateEMA(data: number[], period: number): number[] {
  const ema: number[] = [];
  const multiplier = 2 / (period + 1);

  // First EMA is SMA
  let sum = 0;
  for (let i = 0; i < period; i++) {
    sum += data[i];
    ema.push(i === period - 1 ? sum / period : NaN);
  }

  // Calculate rest EMA
  for (let i = period; i < data.length; i++) {
    if (isNaN(ema[i - 1])) {
      ema.push(NaN);
    } else {
      ema.push((data[i] - ema[i - 1]) * multiplier + ema[i - 1]);
    }
  }

  return ema;
}

/**
 * Calculate Simple Moving Average (SMA)
 */
function calculateSMA(data: number[], period: number): number[] {
  const sma: number[] = [];

  for (let i = 0; i < data.length; i++) {
    if (i < period - 1) {
      sma.push(NaN);
    } else {
      let sum = 0;
      for (let j = 0; j < period; j++) {
        sum += data[i - j];
      }
      sma.push(sum / period);
    }
  }

  return sma;
}

/**
 * Calculate Standard Deviation
 */
function calculateStdDev(data: number[], period: number): number[] {
  const stdDev: number[] = [];

  for (let i = 0; i < data.length; i++) {
    if (i < period - 1) {
      stdDev.push(NaN);
    } else {
      const slice = data.slice(i - period + 1, i + 1);
      const mean = slice.reduce((a, b) => a + b, 0) / period;
      const variance = slice.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / period;
      stdDev.push(Math.sqrt(variance));
    }
  }

  return stdDev;
}

// ============ MACD Calculation ============

/**
 * MACD (Moving Average Convergence Divergence)
 * Parameters: fast=12, slow=26, signal=9
 */
export function calculateMACD(
  closes: number[],
  fast = 12,
  slow = 26,
  signal = 9
): MACDResult {
  const ema12 = calculateEMA(closes, fast);
  const ema26 = calculateEMA(closes, slow);
  const dif = ema12.map((v, i) => (isNaN(v) || isNaN(ema26[i]) ? NaN : v - ema26[i]));

  const difFiltered = dif.filter((v) => !isNaN(v));
  const deaCorrected = calculateEMA(difFiltered, signal);

  const dea: number[] = [];
  let deaIdx = 0;
  for (let i = 0; i < dif.length; i++) {
    if (isNaN(dif[i])) {
      dea.push(NaN);
    } else {
      dea.push(deaIdx < deaCorrected.length ? deaCorrected[deaIdx] : NaN);
      deaIdx++;
    }
  }

  const bar = dif.map((v, i) => (isNaN(v) || isNaN(dea[i]) ? NaN : (v - dea[i]) * 2));

  return { dif, dea, bar };
}

// ============ KDJ Calculation ============

/**
 * KDJ Indicator (Stochastic)
 * Parameters: n=9, m1=3, m2=3
 * m1 and m2 are used for K and D smoothing
 */
export function calculateKDJ(
  highs: number[],
  lows: number[],
  closes: number[],
  n = 9,
  _m1 = 3,
  _m2 = 3
): KDJResult {
  const k: number[] = [];
  const d: number[] = [];
  const j: number[] = [];

  for (let i = 0; i < closes.length; i++) {
    if (i < n - 1) {
      k.push(NaN);
      d.push(NaN);
      j.push(NaN);
      continue;
    }

    // Find highest high and lowest low in the period
    let highest = highs[i - n + 1];
    let lowest = lows[i - n + 1];
    for (let j = i - n + 2; j <= i; j++) {
      if (highs[j] > highest) highest = highs[j];
      if (lows[j] < lowest) lowest = lows[j];
    }

    const rsv = highest === lowest ? 50 : ((closes[i] - lowest) / (highest - lowest)) * 100;

    // K = (2/3) * prevK + (1/3) * rsv
    // D = (2/3) * prevD + (1/3) * K
    // J = 3 * K - 2 * D

    const prevK = k[i - 1];
    const prevD = d[i - 1];

    if (isNaN(prevK)) {
      k.push(rsv);
    } else {
      k.push((2 / 3) * prevK + (1 / 3) * rsv);
    }

    if (isNaN(prevD)) {
      d.push(k[i]);
    } else {
      d.push((2 / 3) * prevD + (1 / 3) * k[i]);
    }

    j.push(3 * k[i] - 2 * d[i]);
  }

  return { k, d, j };
}

// ============ RSI Calculation ============

/**
 * RSI (Relative Strength Index)
 * Default period: 14
 */
export function calculateRSI(closes: number[], period = 14): RSIResult {
  const rsi: number[] = [];
  const gains: number[] = [];
  const losses: number[] = [];

  // Calculate price changes
  for (let i = 0; i < closes.length; i++) {
    if (i === 0) {
      gains.push(0);
      losses.push(0);
      rsi.push(NaN);
      continue;
    }

    const change = closes[i] - closes[i - 1];
    gains.push(change > 0 ? change : 0);
    losses.push(change < 0 ? -change : 0);
  }

  // Calculate RSI
  for (let i = 0; i < closes.length; i++) {
    if (i < period) {
      rsi.push(NaN);
      continue;
    }

    // Calculate average gain and loss
    let avgGain = 0;
    let avgLoss = 0;

    for (let j = i - period + 1; j <= i; j++) {
      avgGain += gains[j];
      avgLoss += losses[j];
    }

    avgGain /= period;
    avgLoss /= period;

    if (avgLoss === 0) {
      rsi.push(100);
    } else {
      const rs = avgGain / avgLoss;
      rsi.push(100 - 100 / (1 + rs));
    }
  }

  return { rsi };
}

// ============ Bollinger Bands Calculation ============

/**
 * BOLL (Bollinger Bands)
 * Parameters: period=20, stdDev=2
 */
export function calculateBOLL(
  closes: number[],
  period = 20,
  stdDevMultiplier = 2
): BOLLResult {
  const middle = calculateSMA(closes, period);
  const std = calculateStdDev(closes, period);

  const upper = middle.map((m, i) => (isNaN(m) || isNaN(std[i]) ? NaN : m + stdDevMultiplier * std[i]));
  const lower = middle.map((m, i) => (isNaN(m) || isNaN(std[i]) ? NaN : m - stdDevMultiplier * std[i]));

  return { upper, middle, lower };
}

// ============ Volume MA Calculation ============

/**
 * Calculate Volume Moving Average (MA5, MA10)
 */
export function calculateVolumeMA(data: KLineData[]): VolumeResult {
  const volumes = data.map((d) => d.volume ?? 0);
  const ma5 = calculateSMA(volumes, 5);
  const ma10 = calculateSMA(volumes, 10);

  return { volume: volumes, ma5, ma10 };
}

// ============ Main Function ============

/**
 * Calculate all technical indicators for K-line data
 */
export function calculateTechnicalIndicators(data: KLineData[]): TechnicalIndicators {
  const closes = data.map((d) => d.close ?? 0);
  const highs = data.map((d) => d.high ?? 0);
  const lows = data.map((d) => d.low ?? 0);

  return {
    macd: calculateMACD(closes),
    kdj: calculateKDJ(highs, lows, closes),
    rsi: calculateRSI(closes),
    boll: calculateBOLL(closes),
    volume: calculateVolumeMA(data),
  };
}
