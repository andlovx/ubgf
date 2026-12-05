import { createContext } from 'react';

/**
 * The pointer's height over a chart, in the pixels of the chart's drawing (the
 * same as its y scale gives), or null when the pointer is not over it.
 * `ChartBlock` follows the pointer and `NearestTooltip` reads it.
 */
export const ChartPointer = createContext<number | null>(null);
