import React, { useMemo, useState } from 'react';
import { MatchAnalysis } from '../types/football';
import {
  buildBookmakerComparison,
  MarketArbitrageAnalysis,
} from '../services/bookmakerArbitrageService';
import { Scale, CheckCircle2, Info, Calculator } from 'lucide-react';

interface BookmakerOddsComparisonCardProps {
  match: MatchAnalysis;
}

type MarketFilter = 'all' | '1x2' | 'total25';

function formatMoney(amount: number): string {
  return Math.round(amount).toLocaleString('ru-RU');
}

export const BookmakerOddsComparisonCard: React.FC<BookmakerOddsComparisonCardProps> = ({
  match,
}) => {
  const [marketFilter, setMarketFilter] = useState<MarketFilter>('all');
  const [bankroll, setBankroll] = useState<number>(10000);

  const comparison = useMemo(() => buildBookmakerComparison(match), [match]);

  if (!comparison) {
    return (
      <section className="p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-neutral-900/40 text-xs text-neutral-600 dark:text-neutral-400 flex items-start gap-2.5">
        <Info className="w-4 h-4 text-neutral-400 shrink-0 mt-0.5" />
        <div>
          <div className="font-semibold text-neutral-800 dark:text-neutral-200">
            Сравнение коэффициентов недоступно
          </div>
          <p className="mt-0.5">
            Для выбранного матча отсутствуют актуальные котировки букмекеров. Как только линия поступит из источника, здесь появится таблица сравнения и расчет вилок.
          </p>
        </div>
      </section>
    );
  }

  const show1X2 = marketFilter === 'all' || marketFilter === '1x2';
  const showTotal = marketFilter === 'all' || marketFilter === 'total25';
  const safeBankroll = Number.isFinite(bankroll) && bankroll > 0 ? bankroll : 10000;

  const renderArbitrageCard = (arb: MarketArbitrageAnalysis) => {
    const guaranteedPayout = safeBankroll / arb.inverseSum;
    const guaranteedProfit = guaranteedPayout - safeBankroll;

    return (
      <div
        key={arb.market}
        className={`p-3.5 rounded-lg border space-y-2.5 ${
          arb.isArbitrage
            ? 'bg-emerald-50/70 dark:bg-emerald-950/20 border-emerald-300/70 dark:border-emerald-800/60'
            : 'bg-white dark:bg-neutral-900 border-neutral-200 dark:border-neutral-800'
        }`}
      >
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-1.5">
            {arb.isArbitrage && (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            )}
            <span>{arb.marketLabel}</span>
          </div>
          <span
            className={`font-mono tabular-nums font-bold ${
              arb.isArbitrage
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-neutral-600 dark:text-neutral-400'
            }`}
          >
            {arb.isArbitrage
              ? `Вилка +${arb.roiPercent.toFixed(2)}%`
              : `Маржа ${Math.abs(arb.roiPercent).toFixed(2)}%`}
          </span>
        </div>

        {/* Best Combination Legs + Stake Split */}
        <div className="divide-y divide-neutral-200/70 dark:divide-neutral-800 text-[11px] font-mono tabular-nums">
          {arb.legs.map((leg) => {
            const stake = safeBankroll * leg.stakeRatio;
            return (
              <div
                key={leg.outcomeCode}
                className="py-1.5 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-bold text-neutral-900 dark:text-white shrink-0">
                    {leg.outcomeCode}
                  </span>
                  <span className="text-neutral-500 dark:text-neutral-400 font-sans truncate">
                    {leg.bookmaker}
                  </span>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="font-bold text-emerald-700 dark:text-emerald-400">
                    {leg.odd.toFixed(2)}
                  </span>
                  <span className="text-neutral-600 dark:text-neutral-300">
                    {formatMoney(stake)} ₽
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        <div className="pt-2 border-t border-neutral-200/80 dark:border-neutral-800 flex items-center justify-between text-[11px] font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
          <span>Σ вер.: {arb.impliedTotalPct.toFixed(2)}%</span>
          {arb.isArbitrage ? (
            <span className="font-bold text-emerald-700 dark:text-emerald-400">
              Профит: +{formatMoney(guaranteedProfit)} ₽
            </span>
          ) : (
            <span>До вилки: {(arb.impliedTotalPct - 100).toFixed(2)}%</span>
          )}
        </div>
      </div>
    );
  };

  const renderOddCell = (odd: number, bestOdd: number) => {
    const isBest = Math.abs(odd - bestOdd) < 0.001;
    return (
      <td
        className={`py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap ${
          isBest
            ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 font-bold'
            : 'text-neutral-800 dark:text-neutral-200'
        }`}
      >
        <span>{odd.toFixed(2)}</span>
        {isBest && (
          <span
            className="ml-1 text-[10px] font-sans font-semibold text-emerald-600 dark:text-emerald-400"
            title="Лучший коэффициент на рынке"
          >
            max
          </span>
        )}
      </td>
    );
  };

  return (
    <section className="bg-neutral-50 dark:bg-neutral-900/40 border border-neutral-200 dark:border-neutral-800 rounded-xl p-4 sm:p-5 space-y-4">
      {/* Header & Market Filter */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-neutral-200 dark:border-neutral-800">
        <div>
          <div className="flex items-center gap-2">
            <Scale className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <h4 className="text-sm font-bold text-neutral-900 dark:text-neutral-100">
              Сравнение коэффициентов букмекеров и поиск вилок
            </h4>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
            <span className="font-mono tabular-nums">{comparison.quotes.length} букмекеров</span>
            <span aria-hidden="true">·</span>
            <span>Подсветка max — лучшие плечи для арбитража</span>
            <span aria-hidden="true">·</span>
            <span
              className={
                comparison.hasAnyArbitrage
                  ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                  : ''
              }
            >
              {comparison.hasAnyArbitrage
                ? `Найдена вилка до +${comparison.bestArbitrageRoi.toFixed(2)}%`
                : 'Прямых вилок сейчас нет'}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Bankroll input for instant stake split */}
          <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-xs">
            <Calculator className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
            <span className="text-neutral-500 dark:text-neutral-400 whitespace-nowrap">Банк:</span>
            <input
              type="number"
              min={100}
              step={500}
              value={bankroll}
              onChange={(e) => setBankroll(Number(e.target.value))}
              className="w-20 bg-transparent font-mono tabular-nums font-semibold text-neutral-900 dark:text-white focus:outline-none text-right"
              aria-label="Сумма банка для расчета плеч вилки"
            />
            <span className="text-neutral-400 font-mono">₽</span>
          </label>

          {/* Market Segmented Control */}
          <div className="inline-flex items-center gap-0.5 p-1 rounded-lg bg-neutral-200/70 dark:bg-neutral-800 text-xs">
            <button
              type="button"
              onClick={() => setMarketFilter('all')}
              className={`px-2.5 py-1 rounded-md font-semibold transition-colors whitespace-nowrap ${
                marketFilter === 'all'
                  ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white shadow-2xs'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              Все рынки
            </button>
            <button
              type="button"
              onClick={() => setMarketFilter('1x2')}
              className={`px-2.5 py-1 rounded-md font-semibold transition-colors whitespace-nowrap ${
                marketFilter === '1x2'
                  ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white shadow-2xs'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              1X2
            </button>
            <button
              type="button"
              onClick={() => setMarketFilter('total25')}
              className={`px-2.5 py-1 rounded-md font-semibold transition-colors whitespace-nowrap ${
                marketFilter === 'total25'
                  ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white shadow-2xs'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              ТБ/ТМ 2.5
            </button>
          </div>
        </div>
      </div>

      {/* Arbitrage Summary & Optimal Stake Split Cards */}
      <div
        className={`grid grid-cols-1 ${
          marketFilter === 'all' ? 'md:grid-cols-2' : ''
        } gap-3`}
      >
        {show1X2 && renderArbitrageCard(comparison.arb1X2)}
        {showTotal && renderArbitrageCard(comparison.arbTotal25)}
      </div>

      {/* Comparative Bookmaker Odds Table */}
      <div className="overflow-x-auto rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
        <table className="w-full text-xs text-left border-collapse">
          <thead>
            <tr className="bg-neutral-100/80 dark:bg-neutral-900/90 text-neutral-600 dark:text-neutral-400 border-b border-neutral-200 dark:border-neutral-800">
              <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Букмекер</th>
              {show1X2 && (
                <>
                  <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                    П1 <span className="font-normal text-neutral-400">({match.homeTeam})</span>
                  </th>
                  <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">Х</th>
                  <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                    П2 <span className="font-normal text-neutral-400">({match.awayTeam})</span>
                  </th>
                  <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                    Маржа 1X2
                  </th>
                </>
              )}
              {showTotal && (
                <>
                  <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">ТБ 2.5</th>
                  <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">ТМ 2.5</th>
                  <th className="py-2.5 px-3 font-semibold text-right whitespace-nowrap">
                    Маржа 2.5
                  </th>
                </>
              )}
            </tr>
          </thead>

          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {comparison.quotes.map((q) => (
              <tr
                key={q.bookmaker}
                className="hover:bg-neutral-50 dark:hover:bg-neutral-800/40 transition-colors"
              >
                <td className="py-2.5 px-3 whitespace-nowrap">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                      {q.bookmaker}
                    </span>
                    {q.updatedMinutesAgo !== undefined && (
                      <span className="text-[10px] font-mono tabular-nums text-neutral-400">
                        {q.updatedMinutesAgo}м назад
                      </span>
                    )}
                  </div>
                </td>

                {show1X2 && (
                  <>
                    {renderOddCell(q.homeWin, comparison.bestOdds.homeWin.odd)}
                    {renderOddCell(q.draw, comparison.bestOdds.draw.odd)}
                    {renderOddCell(q.awayWin, comparison.bestOdds.awayWin.odd)}
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                      {q.margin1X2Percent.toFixed(1)}%
                    </td>
                  </>
                )}

                {showTotal && (
                  <>
                    {renderOddCell(q.totalOver25, comparison.bestOdds.totalOver25.odd)}
                    {renderOddCell(q.totalUnder25, comparison.bestOdds.totalUnder25.odd)}
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-neutral-500 dark:text-neutral-400 whitespace-nowrap">
                      {q.marginTotal25Percent.toFixed(1)}%
                    </td>
                  </>
                )}
              </tr>
            ))}
          </tbody>

          <tfoot>
            <tr className="bg-neutral-100/80 dark:bg-neutral-800/60 border-t border-neutral-200 dark:border-neutral-700 font-mono tabular-nums">
              <td className="py-2.5 px-3 font-sans font-bold text-neutral-900 dark:text-white whitespace-nowrap">
                Максимум по рынку
              </td>
              {show1X2 && (
                <>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    <div className="font-bold text-emerald-700 dark:text-emerald-400">
                      {comparison.bestOdds.homeWin.odd.toFixed(2)}
                    </div>
                    <div className="text-[10px] font-sans text-neutral-500">
                      {comparison.bestOdds.homeWin.bookmaker}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    <div className="font-bold text-emerald-700 dark:text-emerald-400">
                      {comparison.bestOdds.draw.odd.toFixed(2)}
                    </div>
                    <div className="text-[10px] font-sans text-neutral-500">
                      {comparison.bestOdds.draw.bookmaker}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    <div className="font-bold text-emerald-700 dark:text-emerald-400">
                      {comparison.bestOdds.awayWin.odd.toFixed(2)}
                    </div>
                    <div className="text-[10px] font-sans text-neutral-500">
                      {comparison.bestOdds.awayWin.bookmaker}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    <span
                      className={`font-bold ${
                        comparison.arb1X2.isArbitrage
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-neutral-600 dark:text-neutral-300'
                      }`}
                    >
                      {comparison.arb1X2.isArbitrage
                        ? `+${comparison.arb1X2.roiPercent.toFixed(2)}%`
                        : `${comparison.arb1X2.roiPercent.toFixed(2)}%`}
                    </span>
                  </td>
                </>
              )}
              {showTotal && (
                <>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    <div className="font-bold text-emerald-700 dark:text-emerald-400">
                      {comparison.bestOdds.totalOver25.odd.toFixed(2)}
                    </div>
                    <div className="text-[10px] font-sans text-neutral-500">
                      {comparison.bestOdds.totalOver25.bookmaker}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    <div className="font-bold text-emerald-700 dark:text-emerald-400">
                      {comparison.bestOdds.totalUnder25.odd.toFixed(2)}
                    </div>
                    <div className="text-[10px] font-sans text-neutral-500">
                      {comparison.bestOdds.totalUnder25.bookmaker}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    <span
                      className={`font-bold ${
                        comparison.arbTotal25.isArbitrage
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-neutral-600 dark:text-neutral-300'
                      }`}
                    >
                      {comparison.arbTotal25.isArbitrage
                        ? `+${comparison.arbTotal25.roiPercent.toFixed(2)}%`
                        : `${comparison.arbTotal25.roiPercent.toFixed(2)}%`}
                    </span>
                  </td>
                </>
              )}
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
};
