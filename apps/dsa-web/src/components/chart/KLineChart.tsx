import { useEffect, useRef, useState } from 'react';
import { createChart, CandlestickSeries } from 'lightweight-charts';
import type { IChartApi, ISeriesApi, CandlestickData, Time } from 'lightweight-charts';
import { stocksApi, type KLineResponse } from '../../api/stocks';

interface KLineChartProps {
  stockCode: string;
  height?: number;
  className?: string;
}

type Period = 'day' | 'week' | 'month';

const PERIOD_LABELS: Record<Period, string> = {
  day: '日K',
  week: '周K',
  month: '月K',
};

/**
 * K线图表组件
 * 支持日K/周K/月K周期切换
 */
export function KLineChart({ stockCode, height = 400, className = '' }: KLineChartProps) {
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candlestickSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const [period, setPeriod] = useState<Period>('day');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [klineData, setKlineData] = useState<KLineResponse | null>(null);

  // 加载K线数据
  const loadData = async (p: Period) => {
    setLoading(true);
    setError(null);
    try {
      const data = await stocksApi.getKline(stockCode, p);
      setKlineData(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载K线数据失败');
    } finally {
      setLoading(false);
    }
  };

  // 初始化图表
  useEffect(() => {
    if (!chartContainerRef.current) return;

    const chart = createChart(chartContainerRef.current, {
      height,
      layout: {
        background: { color: '#1a1a2e' },
        textColor: '#d1d5db',
      },
      grid: {
        vertLines: { color: '#2d2d44' },
        horzLines: { color: '#2d2d44' },
      },
      crosshair: {
        mode: 1,
      },
      rightPriceScale: {
        borderColor: '#2d2d44',
      },
      timeScale: {
        borderColor: '#2d2d44',
        timeVisible: true,
        secondsVisible: false,
      },
    });

    const candlestickSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#ff4d4d',
      downColor: '#00d46a',
      borderUpColor: '#ff4d4d',
      borderDownColor: '#00d46a',
      wickUpColor: '#ff4d4d',
      wickDownColor: '#00d46a',
    });

    chartRef.current = chart;
    candlestickSeriesRef.current = candlestickSeries;

    // 自适应宽度
    const handleResize = () => {
      if (chartContainerRef.current) {
        chart.applyOptions({ width: chartContainerRef.current.clientWidth });
      }
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      chart.remove();
    };
  }, [height]);

  // 更新图表数据
  useEffect(() => {
    if (!candlestickSeriesRef.current || !klineData?.data?.length) return;

    const candleData: CandlestickData<Time>[] = klineData.data.map((item) => ({
      time: item.date as Time,
      open: item.open ?? 0,
      high: item.high ?? 0,
      low: item.low ?? 0,
      close: item.close ?? 0,
    }));

    candlestickSeriesRef.current.setData(candleData);

    // 自动缩放
    chartRef.current?.timeScale().fitContent();
  }, [klineData]);

  // 切换周期
  useEffect(() => {
    loadData(period);
  }, [stockCode, period]);

  // 周期切换按钮
  const periods: Period[] = ['day', 'week', 'month'];

  return (
    <div className={`bg-[#1a1a2e] rounded-lg p-4 ${className}`}>
      {/* 标题和周期切换 */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <h3 className="text-white font-medium">
            {klineData?.name || stockCode} K线
          </h3>
          {klineData?.source && (
            <span className="text-xs text-muted">数据源: {klineData.source}</span>
          )}
        </div>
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

      {/* 图表容器 */}
      <div ref={chartContainerRef} className="w-full" />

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
