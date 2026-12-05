import Typography from '@mui/material/Typography';
import { ChartsLabelMark } from '@mui/x-charts/ChartsLabel';
import {
  ChartsTooltipCell,
  ChartsTooltipContainer,
  ChartsTooltipPaper,
  ChartsTooltipRow,
  ChartsTooltipTable,
  useAxesTooltip,
  type ChartsTooltipContainerProps,
} from '@mui/x-charts/ChartsTooltip';
import { useYScale } from '@mui/x-charts/hooks';
import { useContext } from 'react';
import { ChartPointer } from './chartPointer';

/** Lines this close to the pointer, in pixels, are shown in the tooltip. */
const RADIUS = 24;

/**
 * The tooltip of a line chart: the week under the pointer, and the values of
 * only the lines near the pointer, highest first. With many lines, such as the
 * rating diagram, a list of every line would cover the chart. When no line is
 * near, it shows the nearest one.
 */
export function NearestTooltip(props: ChartsTooltipContainerProps) {
  return (
    <ChartsTooltipContainer {...props} trigger="axis">
      <NearestContent />
    </ChartsTooltipContainer>
  );
}

function NearestContent() {
  const pointerY = useContext(ChartPointer);
  const tooltip = useAxesTooltip();
  const yScale = useYScale();

  const axis = tooltip?.[0];
  if (!axis) return null;
  const items = axis.seriesItems
    .filter((item) => typeof item.value === 'number')
    .map((item) => ({
      item,
      distance: pointerY === null ? 0 : Math.abs((yScale(item.value as number) ?? 0) - pointerY),
    }));
  if (items.length === 0) return null;
  const nearest = Math.min(...items.map(({ distance }) => distance));
  const shown = items
    .filter(({ distance }) => distance <= Math.max(RADIUS, nearest))
    .map(({ item }) => item)
    .sort((a, b) => (b.value as number) - (a.value as number));

  return (
    <ChartsTooltipPaper>
      <ChartsTooltipTable>
        <Typography component="caption">{axis.axisFormattedValue}</Typography>
        <tbody>
          {shown.map((item) => (
            <ChartsTooltipRow key={item.seriesId}>
              <ChartsTooltipCell component="th">
                <ChartsLabelMark type={item.markType} color={item.color} />
                {item.formattedLabel}
              </ChartsTooltipCell>
              <ChartsTooltipCell component="td">{item.formattedValue}</ChartsTooltipCell>
            </ChartsTooltipRow>
          ))}
        </tbody>
      </ChartsTooltipTable>
    </ChartsTooltipPaper>
  );
}
