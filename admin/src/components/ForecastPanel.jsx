import { usePreferences } from '../data/preferences.js'
import { forecastsFor } from '../data/forecast.js'
import { displayName, unitLabel } from '../data/uzbek.js'
import { asMoney } from '../data/market.js'
import { Empty, PanelTitle } from './Common.jsx'

export function ForecastPanel({ db, product, merchantId }) {
  const { t, language } = usePreferences()
  const rows = forecastsFor(db, product.id, merchantId)
  return <section className="surface mb-5">
    <PanelTitle title={t('Keyingi kuzatuv uchun narx prognozi')} help={t('1 {0} uchun oxirgi uchta narxning medianasi. Xato avvalgi kuzatuvlar bo‘yicha ketma-ket baholangan.', t(unitLabel(product.unit)))} />
    {rows.length ? <div className="table-scroll"><table className="table market-table">
      <thead><tr><th>{t('Sotuvchi')}</th><th>{t('Prognoz qilingan birlik narxi')}</th><th>{t('O‘rtacha mutlaq xato')}</th></tr></thead>
      <tbody>{rows.map(({ merchant, estimate, mae }) => <tr key={merchant.id}>
        <td>{displayName(merchant)}</td><td>{asMoney(estimate, language)}</td><td>{asMoney(mae, language)}</td>
      </tr>)}</tbody>
    </table></div> : <Empty>{t('Prognoz uchun sotuvchining kamida beshta narx kuzatuvi kerak.')}</Empty>}
  </section>
}
