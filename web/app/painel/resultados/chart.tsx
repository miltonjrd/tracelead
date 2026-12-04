// @jsxRuntime automatic
'use client';
import { BarController, BarElement, CategoryScale, Chart, LinearScale, Tooltip, type ChartData } from 'chart.js';
import { useEffect, useRef } from 'react';
import type { ChartDto } from '../../../../src/services/resultsDto.js';

Chart.register(BarController, BarElement, CategoryScale, LinearScale, Tooltip);

const TIPOS = ['conversas', 'vendas'] as const;
const NOMES = { conversas: 'Conversas', vendas: 'Vendas' };

/**
 * Drawn on a canvas, which needs no inline style from the CSP. The text of each bar is also in a list
 * only screen readers see: it is in the HTML before any script runs, and a canvas says nothing to them.
 */
export function ResultsChart({ grafico }: { grafico: ChartDto }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const chart = useRef<Chart<'bar'> | null>(null);
  // The tooltip callback is created once and reads the period on the screen from here.
  const atual = useRef(grafico);

  useEffect(() => {
    const css = getComputedStyle(document.documentElement);
    const token = (name: string) => css.getPropertyValue(name).trim();
    const cores = { conversas: '#4a86d8', vendas: token('--primary') };
    const muted = token('--muted');
    const font = { family: getComputedStyle(document.body).fontFamily, size: 12 };
    chart.current = new Chart(canvas.current!, {
      type: 'bar',
      data: {
        labels: [],
        datasets: TIPOS.map((tipo) => ({ label: NOMES[tipo], data: [], backgroundColor: cores[tipo], borderRadius: 4, maxBarThickness: 28 })),
      },
      options: {
        maintainAspectRatio: false,
        animation: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? false : { duration: 400 },
        // A finger anywhere on the day shows both of its numbers.
        interaction: { mode: 'index', intersect: false },
        scales: {
          x: { grid: { display: false }, border: { color: token('--border') }, ticks: { color: muted, font, maxRotation: 0, autoSkipPadding: 12 } },
          y: { beginAtZero: true, grid: { color: token('--border') }, border: { display: false }, ticks: { color: muted, font, precision: 0, maxTicksLimit: 5 } },
        },
        plugins: {
          tooltip: {
            backgroundColor: token('--text') || '#1c1f1d',
            titleFont: font,
            bodyFont: font,
            padding: 10,
            cornerRadius: 8,
            callbacks: {
              title: (items) => atual.current.pontos[items[0]!.dataIndex]!.rotulo,
              label: (item) => `${item.dataset.label}: ${item.formattedValue}`,
            },
          },
        },
      },
    });
    return () => chart.current!.destroy();
  }, []);

  useEffect(() => {
    atual.current = grafico;
    const data: ChartData<'bar'> = chart.current!.data as ChartData<'bar'>;
    data.labels = grafico.pontos.map((p) => p.eixo);
    TIPOS.forEach((tipo, i) => (data.datasets[i]!.data = grafico.pontos.map((p) => p[tipo].valor)));
    chart.current!.update();
  }, [grafico]);

  return (
    <div className="chart">
      <canvas ref={canvas} role="img" aria-label={grafico.rotulo} />
      <ul className="sr-only">
        {grafico.pontos.flatMap((p) =>
          TIPOS.map((tipo) => (
            <li key={`${p.rotulo} ${tipo}`} className={`bar-${tipo}`}>
              {p[tipo].texto}
            </li>
          )),
        )}
      </ul>
    </div>
  );
}
