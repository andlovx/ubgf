import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { BarChart } from '@mui/x-charts/BarChart';
import { LineChart } from '@mui/x-charts/LineChart';
import { useMemo, useState, type MouseEvent } from 'react';
import { ChartSpec } from '../charts/ChartSpec';
import { ChartPointer } from './chartPointer';
import { NearestTooltip } from './NearestTooltip';

/** Draws one `chart` block of a page, or says what is wrong with its data. */
export function ChartBlock({ source }: { source: string }) {
  const [pointerY, setPointerY] = useState<number | null>(null);
  const result = useMemo(() => {
    try {
      return { spec: ChartSpec.parse(source) };
    } catch (err) {
      return { error: (err as Error).message };
    }
  }, [source]);

  if (result.error !== undefined) {
    return (
      <Alert severity="warning" sx={{ my: 2 }}>
        Diagrammet kunde inte visas. {result.error}
      </Alert>
    );
  }

  const { spec } = result;
  const series = spec.series.map((entry) => ({
    label: entry.label,
    data: entry.data,
    color: entry.color,
    ...(spec.type === 'line' ? { showMark: false, connectNulls: true } : {}),
  }));
  const common = {
    height: spec.height ?? 380,
    xAxis: [
      {
        scaleType: spec.type === 'bar' ? ('band' as const) : ('point' as const),
        data: spec.labels,
        // Many labels (a rating per week) would merge into a solid bar; keep the ticks apart.
        tickSpacing: 64,
        // Labels are cut to fit the axis height, so reserve room for one line of text.
        height: 32,
      },
    ],
    // The rating values start far from zero; let the axis fit the data.
    yAxis: [
      { width: 56, ...(spec.yStep ? { tickMinStep: spec.yStep, tickMaxStep: spec.yStep } : {}) },
    ],
    grid: { horizontal: true },
  };

  // The pointer's height over the chart's drawing, for the tooltip that lists the lines near it.
  const follow = (event: MouseEvent<HTMLElement>) => {
    const surface = event.currentTarget.querySelector('.MuiChartsSurface-root');
    if (surface) setPointerY(event.clientY - surface.getBoundingClientRect().top);
  };

  return (
    <ChartPointer.Provider value={pointerY}>
      <Box
        component="figure"
        sx={{ my: 3, mx: 0 }}
        // Pointer events cover touch; some mice and tools send only mouse events.
        onPointerMove={follow}
        onMouseMove={follow}
        onPointerLeave={() => setPointerY(null)}
      >
        {spec.title && (
          <Typography component="figcaption" variant="subtitle1" sx={{ fontWeight: 600, mb: 1 }}>
            {spec.title}
          </Typography>
        )}
        {spec.type === 'line' ? (
          // With many lines the default tooltip lists them all; this one shows those near the pointer.
          <LineChart {...common} series={series} slots={{ tooltip: NearestTooltip }} />
        ) : (
          <BarChart {...common} series={series} />
        )}
      </Box>
    </ChartPointer.Provider>
  );
}
