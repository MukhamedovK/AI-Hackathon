export function AreaSelect({ areas, selected }) {
  return <label className="field">Hudud
    <select className="select" name="area" defaultValue={selected ?? ''} required>
      <option value="" disabled>Hududni tanlang</option>
      {areas.map(({ _id, code, name }) => <option key={_id ?? code} value={_id ?? code}>{name}</option>)}
    </select>
  </label>
}
