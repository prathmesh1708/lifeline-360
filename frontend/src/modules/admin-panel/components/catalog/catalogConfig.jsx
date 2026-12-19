import { Badge } from '../common/ui'

/**
 * What the admin can edit for each catalogue list. Keys match
 * backend/src/config/catalogRegistry.js (validation lives there).
 */

const rupees = (n) => (n === null || n === undefined || n === '' ? '—' : `₹${Number(n).toLocaleString('en-IN')}`)
const nameCell = (title, sub) => (r) => (
  <div>
    <p className="font-medium text-ink-900">{r[title]}</p>
    {sub ? <p className="text-xs text-ink-500">{typeof sub === 'function' ? sub(r) : r[sub]}</p> : null}
  </div>
)
const codeCol = { key: 'code', header: 'Code', render: (r) => <code className="text-xs text-ink-600">{r.code}</code> }
const thumb = (key) => ({
  key,
  header: '',
  render: (r) => <div className="h-9 w-9 overflow-hidden rounded-lg bg-ink-100">{r[key] ? <img src={r[key]} alt="" className="h-full w-full object-cover" /> : null}</div>,
})

/** What customers are charged at the prices typed so far. Same rule as estimateFare in the backend's dispatch service. */
function FarePreview({ form }) {
  const n = (v) => Number(v) || 0
  const fare = (km) => {
    const full = Math.max(Math.round(n(form.baseFare) + n(form.perKm) * km), n(form.fareMin))
    return n(form.fareMax) ? Math.min(full, n(form.fareMax)) : full
  }
  return (
    <div className="rounded-xl border border-ink-200 bg-ink-50 p-4">
      <p className="text-sm font-semibold text-ink-900">What a trip will cost</p>
      <dl className="mt-2 grid grid-cols-4 gap-3 text-sm">
        {[2, 5, 10, 25].map((km) => (
          <div key={km}>
            <dt className="text-ink-500">{km} km</dt>
            <dd className="font-semibold text-ink-900 tabular-nums">{rupees(fare(km))}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-xs text-ink-500">New bookings use these prices as soon as you save. Trips already booked keep the fare the customer agreed to.</p>
    </div>
  )
}

export const CATALOG_CONFIG = {
  doctors: {
    noun: 'Doctor',
    filters: [{ key: 'specialty', label: 'Specialty', ref: 'specialties' }],
    columns: [thumb('photoUrl'), { key: 'name', header: 'Doctor', render: nameCell('name', (r) => `${r.role || r.specialty} · ${r.experienceYears} yrs`) }, { key: 'fees', header: 'Fees (clinic / video)', render: (r) => `${rupees(r.feeClinic)} / ${rupees(r.feeVideo)}` }, { key: 'clinic', header: 'Clinic', render: nameCell('clinic', 'area') }, codeCol],
    fields: [
      { key: 'name', label: 'Full name' },
      { key: 'specialty', label: 'Specialty', type: 'select', ref: 'specialties' },
      { key: 'photoUrl', label: 'Photo', type: 'image', hint: 'Square photo works best. PNG, JPG or WebP, up to 2 MB.' },
      { key: 'role', label: 'Title shown', hint: 'e.g. Cardiologist' },
      { key: 'degree', label: 'Qualifications', hint: 'e.g. MBBS, MD (Medicine)' },
      { key: 'experienceYears', label: 'Experience (years)', type: 'number' },
      { key: 'languages', label: 'Languages', type: 'tags' },
      { key: 'feeClinic', label: 'Clinic visit fee (₹)', type: 'money' },
      { key: 'feeVideo', label: 'Video consultation fee (₹)', type: 'money' },
      { key: 'clinic', label: 'Clinic / hospital' },
      { key: 'area', label: 'Area' },
      { key: 'city', label: 'City' },
      { key: 'consultDays', label: 'Consulting days', type: 'tags', default: 'mon, tue, wed, thu, fri, sat', hint: 'mon, tue, wed, thu, fri, sat, sun' },
      { key: 'consultHours', label: 'Consulting hours', default: '10:00-13:00, 17:00-20:00', hint: 'e.g. 10:00-13:00, 17:00-20:00 (24-hour clock)' },
      { key: 'slotMinutes', label: 'Minutes per appointment', type: 'number', default: 15 },
      { key: 'offersVideo', label: 'Offers video consultations', type: 'boolean', default: true },
      { key: 'availability', label: 'Availability note', hint: 'Optional text shown on the card, e.g. Weekends by appointment' },
      { key: 'rating', label: 'Rating (0–5)', type: 'number', step: 0.1 },
      { key: 'reviews', label: 'Number of reviews', type: 'number' },
      { key: 'about', label: 'About', type: 'textarea', rows: 4 },
    ],
  },
  specialties: {
    noun: 'Specialty',
    nameField: 'label',
    columns: [{ key: 'label', header: 'Specialty', render: nameCell('label', 'role') }, codeCol],
    fields: [{ key: 'label', label: 'Name', hint: 'e.g. Cardiology' }, { key: 'role', label: 'Doctor title', hint: 'e.g. Cardiologist' }],
  },
  medicines: {
    noun: 'Medicine',
    filters: [
      { key: 'category', label: 'Category', ref: 'medicine-categories' },
      { key: 'rx', label: 'Prescription', options: [{ value: 'true', label: 'Needs Rx' }, { value: 'false', label: 'No Rx' }] },
      { key: 'active', label: 'Status', options: [{ value: 'true', label: 'Live' }, { value: 'false', label: 'Hidden / awaiting approval' }] },
    ],
    columns: [
      thumb('imageUrl'),
      { key: 'name', header: 'Medicine', render: nameCell('name', (r) => [r.maker, r.pack, r.addedByName && `Added by ${r.addedByName}`].filter(Boolean).join(' · ')) },
      { key: 'price', header: 'Price / MRP', render: (r) => (<div><p>{`${rupees(r.price)} / ${rupees(r.mrp)}`}</p>{r.addedBy && !r.adminPrice ? <p className="text-xs text-ink-500">Pharmacy’s price</p> : null}</div>) },
      { key: 'rx', header: 'Rx', render: (r) => (r.rx ? <Badge tone="amber">Rx</Badge> : null) },
      // Customers can only get a medicine some approved pharmacy has in stock: 0 means orders for it fail.
      {
        key: 'stockedBy',
        header: 'Stocked by',
        render: (r) =>
          r.stockedBy == null ? null : r.stockedBy ? (
            <span className="tabular-nums">{r.stockedBy} {r.stockedBy === 1 ? 'pharmacy' : 'pharmacies'}</span>
          ) : (
            <Badge tone="red">No pharmacy</Badge>
          ),
      },
      // Pharmacy-added medicines are saved hidden; switching them to Live approves them.
      { key: 'approval', header: '', render: (r) => (r.addedBy && !r.active ? <Badge tone="blue">Awaiting approval</Badge> : null) },
      codeCol,
    ],
    fields: [
      { key: 'name', label: 'Name' },
      { key: 'category', label: 'Category', type: 'select', ref: 'medicine-categories' },
      { key: 'maker', label: 'Manufacturer' },
      { key: 'pack', label: 'Pack size', hint: 'e.g. Strip of 15 tablets' },
      { key: 'mrp', label: 'MRP (₹)', type: 'money' },
      { key: 'price', label: 'Selling price (₹)', type: 'money', hint: 'Cannot be more than MRP.' },
      { key: 'rx', label: 'Prescription required', type: 'boolean' },
      { key: 'imageUrl', label: 'Product image', type: 'image' },
      { key: 'about', label: 'Description', type: 'textarea' },
    ],
  },
  'medicine-categories': {
    noun: 'Category',
    nameField: 'label',
    columns: [{ key: 'label', header: 'Category', render: (r) => <span className="inline-flex items-center gap-2"><span className="h-4 w-4 rounded" style={{ background: r.tintBg, outline: `2px solid ${r.tintFg}` }} />{r.label}</span> }, codeCol],
    fields: [{ key: 'label', label: 'Name' }, { key: 'tintBg', label: 'Tile colour', type: 'color', default: '#F2F4F3' }, { key: 'tintFg', label: 'Icon colour', type: 'color', default: '#4A5170' }],
  },
  'lab-tests': {
    noun: 'Lab test',
    filters: [{ key: 'kind', label: 'Type', options: [{ value: 'package', label: 'Packages' }, { value: 'test', label: 'Single tests' }] }],
    columns: [{ key: 'name', header: 'Test / package', render: nameCell('name', (r) => (r.kind === 'package' ? `Package · ${r.testsCount} tests` : 'Single test')) }, { key: 'labName', header: 'Offered by', render: (r) => r.labName || 'Lifeline 360' }, { key: 'price', header: 'Price / MRP', render: (r) => `${rupees(r.price)} / ${rupees(r.mrp)}` }, { key: 'turnaround', header: 'Reports', render: (r) => r.turnaround }, codeCol],
    fields: [
      { key: 'name', label: 'Name' },
      { key: 'kind', label: 'Type', type: 'select', default: 'test', options: [{ value: 'test', label: 'Single test' }, { value: 'package', label: 'Health package' }] },
      { key: 'price', label: 'Price (₹)', type: 'money' },
      { key: 'mrp', label: 'MRP (₹)', type: 'money' },
      { key: 'testsCount', label: 'Number of tests', type: 'number', default: 1 },
      { key: 'turnaround', label: 'Report time', hint: 'e.g. Reports in 24 hours' },
      { key: 'sample', label: 'Sample', hint: 'e.g. Blood, urine' },
      { key: 'preparation', label: 'Preparation', hint: 'e.g. 10–12 hours fasting' },
      { key: 'homeCollection', label: 'Home sample collection available', type: 'boolean', default: true },
      { key: 'includes', label: 'What’s included', type: 'lines' },
      { key: 'category', label: 'Category code', hint: 'A code from Lab test categories, e.g. diabetes (optional)' },
    ],
  },
  'lab-categories': {
    noun: 'Lab test category',
    columns: [{ key: 'name', header: 'Category', render: nameCell('name', 'description') }, codeCol],
    fields: [
      { key: 'name', label: 'Name' },
      { key: 'description', label: 'Description', hint: 'Optional' },
    ],
  },
  'lab-slots': {
    noun: 'Collection slot',
    nameField: 'label',
    columns: [{ key: 'label', header: 'Time window', render: (r) => r.label }, codeCol],
    fields: [{ key: 'label', label: 'Time window', hint: 'e.g. 7:00 – 8:00 AM' }],
  },
  'nursing-services': {
    noun: 'Nursing service',
    columns: [thumb('imageUrl'), { key: 'name', header: 'Service', render: nameCell('name', 'short') }, { key: 'packages', header: 'Packages', render: (r) => r.packages.map((p) => `${p.label} ${rupees(p.price)}`).join(' · ') }, codeCol],
    fields: [
      { key: 'name', label: 'Name' },
      { key: 'short', label: 'One-line summary' },
      { key: 'imageUrl', label: 'Image', type: 'image' },
      { key: 'about', label: 'Description', type: 'textarea' },
      { key: 'packages', label: 'Packages & prices', type: 'packages' },
    ],
  },
  'ambulance-types': {
    noun: 'Ambulance type',
    columns: [{ key: 'name', header: 'Type', render: nameCell('name', 'short') }, { key: 'fare', header: 'Minimum – maximum', render: (r) => (r.fareMax ? `${rupees(r.fareMin)} – ${rupees(r.fareMax)}` : `${rupees(r.fareMin)}, no maximum`) }, { key: 'pricing', header: 'Base + per km', render: (r) => (r.baseFare || r.perKm ? `${rupees(r.baseFare)} + ${rupees(r.perKm)}/km` : 'Flat: the minimum') }, codeCol],
    preview: (form) => <FarePreview form={form} />,
    fields: [
      { key: 'name', label: 'Name', hint: 'e.g. Advanced life support' },
      { key: 'short', label: 'Short name', hint: 'e.g. ALS' },
      { key: 'note', label: 'Description', type: 'textarea' },
      { key: 'equipment', label: 'Equipment on board', type: 'tags' },
      { key: 'baseFare', label: 'Base fare (₹)', type: 'money', default: 0, hint: 'Charged on every trip before distance.' },
      { key: 'perKm', label: 'Per km (₹)', type: 'money', step: 'any', default: 0, hint: 'From the pickup to the hospital. With no base or per-km price, every trip costs the minimum fare.' },
      { key: 'fareMin', label: 'Minimum fare (₹)', type: 'money', default: 0, hint: 'A trip never costs less than this.' },
      { key: 'fareMax', label: 'Maximum fare (₹)', type: 'money', default: 0, hint: 'A trip never costs more than this. 0 = no maximum.' },
    ],
  },
  hospitals: {
    noun: 'Hospital',
    filters: [{ key: 'ayushman', label: 'Ayushman', options: [{ value: 'true', label: 'Empanelled' }, { value: 'false', label: 'Not empanelled' }] }],
    columns: [{ key: 'name', header: 'Hospital', render: nameCell('name', (r) => [r.area, r.city, r.state].filter(Boolean).join(', ')) }, { key: 'flags', header: '', render: (r) => <div className="flex flex-wrap gap-1">{r.ayushman ? <Badge tone="blue">Ayushman</Badge> : null}{r.emergency24x7 ? <Badge tone="red">24×7</Badge> : null}{r.bloodBank ? <Badge tone="gray">Blood bank</Badge> : null}</div> }, { key: 'beds', header: 'Beds', className: 'tabular-nums', render: (r) => (r.beds?.total ? `${r.beds.available ?? 0} free of ${r.beds.total}` : '—') }, codeCol],
    fields: [
      { key: 'name', label: 'Name' },
      { key: 'phone', label: 'Phone' },
      { key: 'state', label: 'State' },
      { key: 'city', label: 'City' },
      { key: 'area', label: 'Area' },
      { key: 'beds', label: 'Beds', type: 'beds', wide: true },
      { key: 'address', label: 'Address', type: 'textarea', rows: 2 },
      { key: 'location', label: 'Map position', type: 'location' },
      { key: 'specialities', label: 'Specialities', type: 'tags', wide: true },
      { key: 'ayushman', label: 'Ayushman (PM-JAY) empanelled', type: 'boolean', hint: 'Shown in the website’s Ayushman hospital finder.' },
      { key: 'emergency24x7', label: '24×7 emergency', type: 'boolean' },
      { key: 'bloodBank', label: 'Has its own blood bank', type: 'boolean' },
    ],
  },
  labs: {
    noun: 'Laboratory',
    columns: [{ key: 'name', header: 'Laboratory', render: nameCell('name', (r) => [r.area, r.city].filter(Boolean).join(', ')) }, { key: 'accreditation', header: 'Accreditation', render: (r) => r.accreditation || '—' }, { key: 'phone', header: 'Phone', render: (r) => r.phone || '—' }, codeCol],
    fields: [
      { key: 'name', label: 'Name' },
      { key: 'accreditation', label: 'Accreditation', hint: 'e.g. NABL MC-1234' },
      { key: 'phone', label: 'Phone' },
      { key: 'city', label: 'City' },
      { key: 'area', label: 'Area' },
      { key: 'address', label: 'Address', type: 'textarea', rows: 2 },
    ],
  },
  'blood-banks': {
    noun: 'Blood bank',
    columns: [{ key: 'name', header: 'Blood bank', render: nameCell('name', (r) => [r.area, r.city].filter(Boolean).join(', ')) }, { key: 'hours', header: 'Hours', render: (r) => r.hours }, { key: 'stock', header: 'Units in stock', className: 'tabular-nums', render: (r) => Object.values(r.stock || {}).reduce((a, b) => a + b, 0) }, { key: 'accepting', header: 'Requests', render: (r) => (r.accepting === false ? <Badge tone="gray">Paused</Badge> : <Badge tone="green">Open</Badge>) }, {
        key: 'partner',
        header: 'Managed by',
        render: (r) =>
          r.partner ? (
            <div>
              <p>Bank (own panel)</p>
              {r.loginPhone ? <p className="text-xs text-ink-500 tabular-nums">Login: {r.loginPhone}</p> : null}
            </div>
          ) : (
            'Lifeline team'
          ),
      }, codeCol],
    fields: [
      { key: 'name', label: 'Name' },
      { key: 'phone', label: 'Contact phone (shown to patients)', hint: 'Not the login number. A bank with its own panel signs in at /blood-bank with its login number, shown under “Managed by” in the list and on the Registrations tab.' },
      { key: 'city', label: 'City' },
      { key: 'area', label: 'Area' },
      { key: 'hours', label: 'Opening hours', default: 'Open 24 hours' },
      { key: 'address', label: 'Address', type: 'textarea', rows: 2 },
      { key: 'location', label: 'Map position', type: 'location' },
      { key: 'stock', label: 'Units available by blood group', type: 'stock' },
      { key: 'accepting', label: 'Taking new requests', type: 'boolean', default: true },
    ],
  },
  'membership-plans': {
    noun: 'Plan',
    columns: [{ key: 'name', header: 'Plan', render: nameCell('name', 'description') }, { key: 'price', header: 'Price', render: (r) => (r.price === null ? <span className="text-ink-500">Announced at launch</span> : `${rupees(r.price)} ${r.cadence}`) }, { key: 'durationDays', header: 'Valid for', render: (r) => `${r.durationDays} days` }, { key: 'featured', header: '', render: (r) => (r.featured ? <Badge tone="blue">Featured</Badge> : null) }, codeCol],
    fields: [
      { key: 'name', label: 'Name' },
      { key: 'price', label: 'Price (₹)', type: 'money', hint: 'Leave empty to show “announced at launch”.' },
      { key: 'cadence', label: 'Price label', hint: 'e.g. per month' },
      { key: 'durationDays', label: 'Valid for (days)', type: 'number', default: 30 },
      { key: 'familyMembers', label: 'People covered', type: 'number', default: 1 },
      { key: 'description', label: 'Description', type: 'textarea', rows: 2 },
      { key: 'points', label: 'Plan highlights', type: 'lines' },
      { key: 'featured', label: 'Highlight this plan', type: 'boolean' },
    ],
  },
  'membership-benefits': {
    noun: 'Benefit',
    nameField: 'title',
    columns: [{ key: 'title', header: 'Benefit', render: nameCell('title', 'text') }, codeCol],
    fields: [{ key: 'title', label: 'Title' }, { key: 'icon', label: 'Icon name', hint: 'Website icon, e.g. stethoscope, flask, zap' }, { key: 'text', label: 'Description', type: 'textarea', rows: 2 }],
  },
}
