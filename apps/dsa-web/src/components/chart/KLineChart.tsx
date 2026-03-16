import { useEffect, useRef, useState, useCallback } from 'react';
import { createChart, CandlestickSeries, HistogramSeries, LineSeries } from 'lightweight-charts';
import type { IChartApi, ISeriesApi, CandlestickData, HistogramData, LineData, Time } from 'lightweight-charts';
import { stocksApi, type KLineResponse } from '../../api/stocks';
import { calculateTechnicalIndicators, type TechnicalIndicators } from '../../utils/technicalIndicators';

interface KLineChartProps {
  stockCode: string;
  height?: number;
  className?: string;
}

type Period = 'day' | 'week' | 'month';

type IndicatorType = 'macd' | 'kdj' | 'rsi' | 'boll';

// 默认显示 MACD
type IndicatorState = IndicatorType;

const PERIOD_LABELS: Record<Period, string> = {
  day: '日K',
  week: '周K',
  month: '月K',
};

const INDICATOR_LABELS: Record<IndicatorType, string> = {
  macd: 'MACD',
  kdj: 'KDJ',
  rsi: 'RSI',
  boll: 'BOLL',
};

// 图表颜色配置
const COLORS = {
  background: '#1a1a2e',
  text: '#d1d5db',
  grid: '#2d2d44',
  upColor: '#ff4d4d',
  downColor: '#00d46a',
  macd: {
    bar: '#00d4ff',
    dif: '#ff6b6b',
    dea: '#4ecdc4',
  },
  kdj: {
    k: '#ffd93d',
    d: '#6bcb77',
    j: '#ff6b6b',
  },
  rsi: '#c56cf0',
  boll: {
    upper: '#ff6b6b',
    middle: '#ffd93d',
    lower: '#6bcb77',
  },
  volume: {
    ma5: '#ffd93d',
    ma10: '#4ecdc4',
  },
};

// 图表高度配置
const CHART_CONFIG = {
  mainHeight: 260,
  volumeHeight: 100,
  indicatorHeight: 100,
  indicatorGap: 8,
};

// ============ Utility Functions ============

/**
 * Convert date string to Lightweight Charts Time format
 * Accepts: YYYY-MM-DD, YYYY-MM-DD HH:mm:ss, Unix timestamp (seconds)
 * Returns: Time (string in YYYY-MM-DD format or Unix timestamp)
 */
function toChartTime(dateValue: string | number | null | undefined): Time | null {
  if (!dateValue) return null;

  // If it's already a number, assume it's a Unix timestamp (in seconds)
  if (typeof dateValue === 'number') {
    // Convert to milliseconds if needed (if it's in seconds)
    if (dateValue > 1e12) {
      return (dateValue / 1000) as Time;
    }
    return dateValue as Time;
  }

  // If it's a string, try to parse it
  if (typeof dateValue === 'string') {
    // Already in YYYY-MM-DD format
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateValue)) {
      return dateValue as Time;
    }
    // Try to parse as date
    const date = new Date(dateValue);
    if (!isNaN(date.getTime())) {
      return date.toISOString().split('T')[0] as Time;
    }
  }

  return null;
}

/**
 * K线图表组件
 * 支持日K/周K/月K周期切换
 * 支持MACD、KDJ、RSI、BOLL技术指标显示
 */
export function KLineChart({ stockCode, height = 400, className = '' }: KLineChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const indicatorChartsRef = useRef<IChartApi[]>([]);

  // Series refs
  const candlestickSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const volumeMa5SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const volumeMa10SeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const macdBarSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const macdDifSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const macdDeaSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const kdjKSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const kdjDSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const kdjJSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const rsiSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const bollUpperSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const bollMiddleSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);
  const bollLowerSeriesRef = useRef<ISeriesApi<'Line'> | null>(null);

  const [period, setPeriod] = useState<Period>('day');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [klineData, setKlineData] = useState<KLineResponse | null>(null);
  const [indicators, setIndicators] = useState<IndicatorState>('macd');
  const [indicatorsData, setIndicatorsData] = useState<TechnicalIndicators | null>(null);

  // 计算高度：成交量固定显示 + 当前选中的指标
  const mainChartHeight = CHART_CONFIG.mainHeight;
  const volumeHeight = CHART_CONFIG.volumeHeight;
  const totalIndicatorsHeight = CHART_CONFIG.indicatorHeight + CHART_CONFIG.indicatorGap;
  const totalHeight = mainChartHeight + volumeHeight + CHART_CONFIG.indicatorGap + totalIndicatorsHeight;

  // 加载K线数据
  const loadData = async (p: Period) => {
    setLoading(true);
    setError(null);
    try {
      const data = await stocksApi.getKline(stockCode, p);
      setKlineData(data);

      // 计算技术指标
      const techIndicators = calculateTechnicalIndicators(data.data);
      setIndicatorsData(techIndicators);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载K线数据失败');
    } finally {
      setLoading(false);
    }
  };

  // 初始化主图表
  useEffect(() => {
    if (!containerRef.current) return;

    // 清理旧图表
    if (chartRef.current) {
      chartRef.current.remove();
    }
    indicatorChartsRef.current.forEach((chart) => chart.remove());
    indicatorChartsRef.current = [];

    const mainContainer = containerRef.current;

    // 创建主图表（K线）
    const chart = createChart(mainContainer, {
      width: mainContainer.clientWidth,
      height: mainChartHeight,
      layout: {
        background: { color: COLORS.background },
        textColor: COLORS.text,
      },
      grid: {
        vertLines: { color: COLORS.grid },
        horzLines: { color: COLORS.grid },
      },
      crosshair: {
        mode: 1,
        vertLine: {
          width: 1,
          color: 'rgba(0, 212, 255, 0.5)',
          style: 2,
          labelBackgroundColor: '#00d4ff',
        },
        horzLine: {
          width: 1,
          color: 'rgba(0, 212, 255, 0.5)',
          style: 2,
          labelBackgroundColor: '#00d4ff',
        },
      },
      rightPriceScale: {
        borderColor: COLORS.grid,
        visible: false,
      },
      timeScale: {
        borderColor: COLORS.grid,
        timeVisible: true,
        secondsVisible: false,
      },
    });

    // 添加K线系列
    const candlestickSeries = chart.addSeries(CandlestickSeries, {
      upColor: COLORS.upColor,
      downColor: COLORS.downColor,
      borderUpColor: COLORS.upColor,
      borderDownColor: COLORS.downColor,
      wickUpColor: COLORS.upColor,
      wickDownColor: COLORS.downColor,
    });

    chartRef.current = chart;
    candlestickSeriesRef.current = candlestickSeries;

    // 同步十字光标 - 使用 requestAnimationFrame 延迟执行，避免初始化时报错
    chart.timeScale().subscribeVisibleTimeRangeChange(() => {
      const visibleRange = chart.timeScale().getVisibleRange();
      if (!visibleRange) return;
      requestAnimationFrame(() => {
        indicatorChartsRef.current.forEach((indicatorChart) => {
          try {
            indicatorChart.timeScale().setVisibleRange(visibleRange);
          } catch (e) {
            // 忽略同步错误
          }
        });
      });
    });

    // 自适应宽度
    const handleResize = () => {
      if (mainContainer) {
        chart.applyOptions({ width: mainContainer.clientWidth });
        indicatorChartsRef.current.forEach((indicatorChart) => {
          indicatorChart.applyOptions({ width: mainContainer.clientWidth });
        });
      }
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      chart.remove();
      indicatorChartsRef.current.forEach((c) => c.remove());
    };
  }, [height]);

  // 初始化指标图表
  const initIndicatorCharts = useCallback(() => {
    if (!containerRef.current || !chartRef.current) return;

    // 清理旧的指标图表
    indicatorChartsRef.current.forEach((c) => c.remove());
    indicatorChartsRef.current = [];

    const mainChart = chartRef.current;
    const mainContainer = containerRef.current;
    let currentTop = mainChartHeight + CHART_CONFIG.volumeHeight + CHART_CONFIG.indicatorGap;

    // 成交量图表（固定显示在K线下方）
    const volumeChart = createChart(mainContainer, {
      width: mainContainer.clientWidth,
      height: CHART_CONFIG.volumeHeight,
      layout: {
        background: { color: COLORS.background },
        textColor: COLORS.text,
      },
      grid: {
        vertLines: { color: COLORS.grid },
        horzLines: { color: COLORS.grid },
      },
      rightPriceScale: {
        borderColor: COLORS.grid,
        visible: false,
      },
      timeScale: {
        borderColor: COLORS.grid,
        timeVisible: true,
        secondsVisible: false,
      },
    });
    volumeChart.priceScale('right').applyOptions({ scaleMargins: { top: 0.1, bottom: 0.1 } });

    const volumeSeries = volumeChart.addSeries(HistogramSeries, {
      priceFormat: { type: 'volume' },
    });
    const volumeMa5Series = volumeChart.addSeries(LineSeries, {
      color: COLORS.volume.ma5,
      lineWidth: 1,
    });
    const volumeMa10Series = volumeChart.addSeries(LineSeries, {
      color: COLORS.volume.ma10,
      lineWidth: 1,
    });

    volumeSeriesRef.current = volumeSeries;
    volumeMa5SeriesRef.current = volumeMa5Series;
    volumeMa10SeriesRef.current = volumeMa10Series;

    indicatorChartsRef.current.push(volumeChart);
    currentTop += CHART_CONFIG.volumeHeight + CHART_CONFIG.indicatorGap;

    // MACD 图表
    if (indicators === 'macd') {
      const macdChart = createChart(mainContainer, {
        width: mainContainer.clientWidth,
        height: CHART_CONFIG.indicatorHeight,
        layout: {
          background: { color: COLORS.background },
          textColor: COLORS.text,
        },
        grid: {
          vertLines: { color: COLORS.grid },
          horzLines: { color: COLORS.grid },
        },
        rightPriceScale: {
          borderColor: COLORS.grid,
        },
        timeScale: {
          borderColor: COLORS.grid,
          timeVisible: true,
          secondsVisible: false,
        },
      });
      macdChart.priceScale('right').applyOptions({ scaleMargins: { top: 0.1, bottom: 0.1 } });

      const macdBarSeries = macdChart.addSeries(HistogramSeries, {
        color: COLORS.macd.bar,
        priceFormat: { type: 'volume' },
      });
      const macdDifSeries = macdChart.addSeries(LineSeries, {
        color: COLORS.macd.dif,
        lineWidth: 1,
      });
      const macdDeaSeries = macdChart.addSeries(LineSeries, {
        color: COLORS.macd.dea,
        lineWidth: 1,
      });

      macdBarSeriesRef.current = macdBarSeries;
      macdDifSeriesRef.current = macdDifSeries;
      macdDeaSeriesRef.current = macdDeaSeries;

      indicatorChartsRef.current.push(macdChart);
      currentTop += CHART_CONFIG.indicatorHeight;
    }

    // KDJ 图表
    if (indicators === 'kdj') {
      const kdjChart = createChart(mainContainer, {
        width: mainContainer.clientWidth,
        height: CHART_CONFIG.indicatorHeight,
        layout: {
          background: { color: COLORS.background },
          textColor: COLORS.text,
        },
        grid: {
          vertLines: { color: COLORS.grid },
          horzLines: { color: COLORS.grid },
        },
        rightPriceScale: {
          borderColor: COLORS.grid,
        },
        timeScale: {
          borderColor: COLORS.grid,
          timeVisible: true,
          secondsVisible: false,
        },
      });
      kdjChart.priceScale('right').applyOptions({ scaleMargins: { top: 0.1, bottom: 0.1 } });

      const kdjKSeries = kdjChart.addSeries(LineSeries, { color: COLORS.kdj.k, lineWidth: 1 });
      const kdjDSeries = kdjChart.addSeries(LineSeries, { color: COLORS.kdj.d, lineWidth: 1 });
      const kdjJSeries = kdjChart.addSeries(LineSeries, { color: COLORS.kdj.j, lineWidth: 1 });

      kdjKSeriesRef.current = kdjKSeries;
      kdjDSeriesRef.current = kdjDSeries;
      kdjJSeriesRef.current = kdjJSeries;

      indicatorChartsRef.current.push(kdjChart);
      currentTop += CHART_CONFIG.indicatorHeight;
    }

    // RSI 图表
    if (indicators === 'rsi') {
      const rsiChart = createChart(mainContainer, {
        width: mainContainer.clientWidth,
        height: CHART_CONFIG.indicatorHeight,
        layout: {
          background: { color: COLORS.background },
          textColor: COLORS.text,
        },
        grid: {
          vertLines: { color: COLORS.grid },
          horzLines: { color: COLORS.grid },
        },
        rightPriceScale: {
          borderColor: COLORS.grid,
        },
        timeScale: {
          borderColor: COLORS.grid,
          timeVisible: true,
          secondsVisible: false,
        },
      });
      rsiChart.priceScale('right').applyOptions({ scaleMargins: { top: 0.1, bottom: 0.1 } });

      const rsiSeries = rsiChart.addSeries(LineSeries, {
        color: COLORS.rsi,
        lineWidth: 1,
      });

      rsiSeriesRef.current = rsiSeries;

      indicatorChartsRef.current.push(rsiChart);
      currentTop += CHART_CONFIG.indicatorHeight;
    }

    // BOLL 图表
    if (indicators === 'boll') {
      const bollChart = createChart(mainContainer, {
        width: mainContainer.clientWidth,
        height: CHART_CONFIG.indicatorHeight,
        layout: {
          background: { color: COLORS.background },
          textColor: COLORS.text,
        },
        grid: {
          vertLines: { color: COLORS.grid },
          horzLines: { color: COLORS.grid },
        },
        rightPriceScale: {
          borderColor: COLORS.grid,
        },
        timeScale: {
          borderColor: COLORS.grid,
          timeVisible: true,
          secondsVisible: false,
        },
      });
      bollChart.priceScale('right').applyOptions({ scaleMargins: { top: 0.1, bottom: 0.1 } });

      const bollUpperSeries = bollChart.addSeries(LineSeries, { color: COLORS.boll.upper, lineWidth: 1 });
      const bollMiddleSeries = bollChart.addSeries(LineSeries, { color: COLORS.boll.middle, lineWidth: 1 });
      const bollLowerSeries = bollChart.addSeries(LineSeries, { color: COLORS.boll.lower, lineWidth: 1 });

      bollUpperSeriesRef.current = bollUpperSeries;
      bollMiddleSeriesRef.current = bollMiddleSeries;
      bollLowerSeriesRef.current = bollLowerSeries;

      indicatorChartsRef.current.push(bollChart);
    }

    // 同步时间轴
    indicatorChartsRef.current.forEach((indicatorChart) => {
      indicatorChart.timeScale().subscribeVisibleTimeRangeChange(() => {
        const visibleRange = indicatorChart.timeScale().getVisibleRange();
        if (!visibleRange) return;
        requestAnimationFrame(() => {
          try {
            mainChart.timeScale().setVisibleRange(visibleRange);
          } catch (e) {
            // 忽略同步错误
          }
        });
      });
    });
  }, [indicators, mainChartHeight]);

  // 更新主图数据
  useEffect(() => {
    if (!candlestickSeriesRef.current || !klineData?.data?.length) return;

    const candleData: CandlestickData<Time>[] = klineData.data
      .map((item) => {
        const time = toChartTime(item.date);
        if (!time) return null;
        return {
          time,
          open: item.open ?? 0,
          high: item.high ?? 0,
          low: item.low ?? 0,
          close: item.close ?? 0,
        };
      })
      .filter((d): d is CandlestickData<Time> => d !== null);

    if (candleData.length === 0) return;
    
    candlestickSeriesRef.current.setData(candleData);
    chartRef.current?.timeScale().fitContent();
  }, [klineData]);

  // 更新指标数据
  useEffect(() => {
    if (!indicatorsData || !klineData?.data?.length) return;

    const dates = klineData.data.map((d) => toChartTime(d.date)).filter((d): d is Time => d !== null);
    const dataLength = Math.min(dates.length, indicatorsData.volume.volume.length);

    if (dataLength === 0) return;

    // 成交量数据（固定显示）
    if (volumeSeriesRef.current && volumeMa5SeriesRef.current && volumeMa10SeriesRef.current && indicatorsData.volume) {
      const volumeData: HistogramData<Time>[] = [];
      const volumeMa5Data: LineData<Time>[] = [];
      const volumeMa10Data: LineData<Time>[] = [];

      for (let i = 0; i < dataLength; i++) {
        const time = dates[i];
        const klineItem = klineData.data[i];
        if (!time || !klineItem) continue;
        
        volumeData.push({
          time,
          value: indicatorsData.volume.volume[i] ?? 0,
          color: (klineItem.close ?? 0) >= (klineItem.open ?? 0) ? COLORS.upColor : COLORS.downColor,
        });
        volumeMa5Data.push({ time, value: indicatorsData.volume.ma5[i] ?? 0 });
        volumeMa10Data.push({ time, value: indicatorsData.volume.ma10[i] ?? 0 });
      }

      volumeSeriesRef.current.setData(volumeData);
      volumeMa5SeriesRef.current.setData(volumeMa5Data);
      volumeMa10SeriesRef.current.setData(volumeMa10Data);
    }

    // MACD 数据
    if (indicators === 'macd' && macdBarSeriesRef.current && macdDifSeriesRef.current && macdDeaSeriesRef.current) {
      const macdBarData: HistogramData<Time>[] = [];
      const macdDifData: LineData<Time>[] = [];
      const macdDeaData: LineData<Time>[] = [];

      for (let i = 0; i < dataLength; i++) {
        const time = dates[i];
        if (!time) continue;
        macdBarData.push({
          time,
          value: indicatorsData.macd.bar[i] ?? 0,
          color: (indicatorsData.macd.bar[i] ?? 0) >= 0 ? COLORS.upColor : COLORS.downColor,
        });
        macdDifData.push({ time, value: indicatorsData.macd.dif[i] ?? 0 });
        macdDeaData.push({ time, value: indicatorsData.macd.dea[i] ?? 0 });
      }

      macdBarSeriesRef.current.setData(macdBarData);
      macdDifSeriesRef.current.setData(macdDifData);
      macdDeaSeriesRef.current.setData(macdDeaData);
    }

    // KDJ 数据
    if (indicators === 'kdj' && kdjKSeriesRef.current && kdjDSeriesRef.current && kdjJSeriesRef.current) {
      const kdjKData: LineData<Time>[] = [];
      const kdjDData: LineData<Time>[] = [];
      const kdjJData: LineData<Time>[] = [];

      for (let i = 0; i < dataLength; i++) {
        const time = dates[i];
        if (!time) continue;
        kdjKData.push({ time, value: indicatorsData.kdj.k[i] ?? 0 });
        kdjDData.push({ time, value: indicatorsData.kdj.d[i] ?? 0 });
        kdjJData.push({ time, value: indicatorsData.kdj.j[i] ?? 0 });
      }

      kdjKSeriesRef.current.setData(kdjKData);
      kdjDSeriesRef.current.setData(kdjDData);
      kdjJSeriesRef.current.setData(kdjJData);
    }

    // RSI 数据
    if (indicators === 'rsi' && rsiSeriesRef.current) {
      const rsiData: LineData<Time>[] = [];

      for (let i = 0; i < dataLength; i++) {
        const time = dates[i];
        if (!time) continue;
        rsiData.push({ time, value: indicatorsData.rsi.rsi[i] ?? 0 });
      }

      rsiSeriesRef.current.setData(rsiData);
    }

    // BOLL 数据
    if (indicators === 'boll' && bollUpperSeriesRef.current && bollMiddleSeriesRef.current && bollLowerSeriesRef.current) {
      const bollUpperData: LineData<Time>[] = [];
      const bollMiddleData: LineData<Time>[] = [];
      const bollLowerData: LineData<Time>[] = [];

      for (let i = 0; i < dataLength; i++) {
        const time = dates[i];
        if (!time) continue;
        bollUpperData.push({ time, value: indicatorsData.boll.upper[i] ?? 0 });
        bollMiddleData.push({ time, value: indicatorsData.boll.middle[i] ?? 0 });
        bollLowerData.push({ time, value: indicatorsData.boll.lower[i] ?? 0 });
      }

      bollUpperSeriesRef.current.setData(bollUpperData);
      bollMiddleSeriesRef.current.setData(bollMiddleData);
      bollLowerSeriesRef.current.setData(bollLowerData);
    }

    // 让所有指标图自适应内容
    indicatorChartsRef.current.forEach((chart) => {
      try {
        chart.timeScale().fitContent();
      } catch (e) {
        // 忽略错误
      }
    });
  }, [indicatorsData, indicators, klineData]);

  // 当指标显示状态变化时，重新初始化指标图表
  useEffect(() => {
    initIndicatorCharts();
  }, [indicators, initIndicatorCharts]);

  // 切换周期
  useEffect(() => {
    loadData(period);
  }, [stockCode, period]);

  // 周期切换按钮
  const periods: Period[] = ['day', 'week', 'month'];
  const indicatorTypes: IndicatorType[] = ['macd', 'kdj', 'rsi', 'boll'];

  return (
    <div className={`bg-[#1a1a2e] rounded-lg p-4 ${className}`}>
      {/* 标题、周期切换和指标切换 */}
      <div className="flex flex-wrap items-center justify-between mb-4 gap-2">
        <div className="flex items-center gap-3">
          <h3 className="text-white font-medium">
            {klineData?.name || stockCode} K线
          </h3>
          {klineData?.source && (
            <span className="text-xs text-muted">数据源: {klineData.source}</span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* 指标切换（单选模式） */}
          <div className="flex gap-1 mr-2">
            {indicatorTypes.map((ind) => (
              <button
                key={ind}
                onClick={() => setIndicators(ind)}
                className={`px-2 py-1 text-xs rounded transition-colors ${
                  indicators === ind
                    ? 'bg-purple/20 text-purple border border-purple/30'
                    : 'bg-[#2d2d44] text-gray-500 hover:bg-[#3d3d54]'
                }`}
              >
                {INDICATOR_LABELS[ind]}
              </button>
            ))}
          </div>
          {/* 周期切换 */}
          <div className="flex gap-1">
            {periods.map((p) => (
              <button
                key={p}
                onClick={() => setPeriod(p)}
                className={`px-3 py-1 text-sm rounded transition-colors ${
                  period === p
                    ? 'bg-cyan text-white'
                    : 'bg-[#2d2d44] text-gray-400 hover:bg-[#3d3d54]'
                }`}
              >
                {PERIOD_LABELS[p]}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 图表容器 */}
      <div ref={containerRef} className="w-full" style={{ height: totalHeight }} />

      {/* 加载状态 - 使用 fixed 定位固定在屏幕中，确保层级最高且不随页面滚动 */}
      {loading && (
        <div className="fixed inset-0 flex items-center justify-center bg-black/40 z-50 pointer-events-none">
          <div className="flex flex-col items-center gap-2 bg-[#1a1a2e]/90 px-6 py-4 rounded-lg shadow-2xl backdrop-blur-sm pointer-events-auto">
            <svg className="w-8 h-8 animate-spin text-cyan" fill="none" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
            </svg>
            <span className="text-cyan text-sm font-medium">加载中...</span>
          </div>
        </div>
      )}

      {/* 错误提示 */}
      {error && (
        <div className="mt-2 text-red-400 text-sm">{error}</div>
      )}
    </div>
  );
}
