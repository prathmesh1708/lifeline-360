import { useCallback, useEffect, useMemo, useState } from 'react'
import { io } from 'socket.io-client'
import { REALTIME } from '@/lib/realtime'
import { Radio, RefreshCw } from 'lucide-react'
import { bloodRequestsApi, doctorAppointmentsApi, hospitalRequestsApi, labBookingsApi, medicineOrdersApi, nursingBookingsApi, operationsApi } from '../../services/adminApi'
import { useList } from '../../hooks/useList'
import { DataTable, SearchBox } from '../../components/common/DataTable'
import { Alert, Badge, Btn, Card, PageHeader, Tabs, formatDateTime } from '../../components/common/ui'
import AmbulanceBookingDetail, { AMB_STATUS, AmbStatus, rupees } from '../../components/bookings/AmbulanceBookingDetail'
import MedicineOrderDetail, { MED_STATUS, MedStatus } from '../../components/bookings/MedicineOrderDetail'
import NursingBookingDetail, { NUR_STATUS, NurStatus } from '../../components/bookings/NursingBookingDetail'
import LabBookingDetail, { LAB_STATUS, LabStatus } from '../../components/bookings/LabBookingDetail'
import DoctorAppointmentDetail, { DOC_STATUS, DocStatus } from '../../components/bookings/DoctorAppointmentDetail'
import BloodRequestDetail, { BLOOD_STATUS, BloodStatus } from '../../components/bookings/BloodRequestDetail'
import HospitalRequestDetail, { HOSPITAL_STATUS, HospitalStatus } from '../../components/bookings/HospitalRequestDetail'

const minutesSince = (d) => (d ? Math.max(0, Math.round((Date.now() - new Date(d).getTime()) / 60000)) : null)
const ago = (d) => {
  const m = minutesSince(d)
  return m == null ? '—' : m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.floor(m / 60)} h ${m % 60} min ago`
}

/**
 * Live operations: every active ambulance trip and every online driver,
 * updated instantly over Socket.IO (and re-fetched every 30 s as a safety net).
 */
export function LiveOperationsPage() {
  const [data, setData] = useState({ bookings: [], drivers: [] })
  const [error, setError] = useState('')
  const [connected, setConnected] = useState(false)
  const [openId, setOpenId] = useState(null)
  const [, tick] = useState(0)

  const load = useCallback(() => operationsApi.live().then((r) => { setData(r.data); setError('') }).catch((e) => setError(e.message)), [])

  useEffect(() => {
    load()
    const refresh = setInterval(load, 30000)
    const clock = setInterval(() => tick((t) => t + 1), 15000) // keep "x min ago" fresh
    const socket = io({ path: '/api/socket.io', withCredentials: true, transports: ['websocket', 'polling'], autoConnect: REALTIME })
    socket.on('connect', () => setConnected(true))
    socket.on('disconnect', () => setConnected(false))
    socket.on('ops:booking', (b) =>
      setData((d) => {
        const live = ['searching', 'accepted', 'arrived', 'on_board', 'reached', 'no_driver'].includes(b.status)
        const others = d.bookings.filter((x) => x.id !== b.id)
        // Socket payloads lack the populated customer; keep the one we already have.
        const prev = d.bookings.find((x) => x.id === b.id)
        return { ...d, bookings: live ? [...others, { ...b, customer: prev?.customer ?? b.customer }].sort((x, y) => new Date(x.createdAt) - new Date(y.createdAt)) : others }
      })
    )
    socket.on('ops:driver', (u) =>
      setData((d) => {
        const exists = d.drivers.find((x) => String(x.user) === u.user)
        if (!u.online) return { ...d, drivers: d.drivers.filter((x) => String(x.user) !== u.user) }
        if (!exists) {
          load() // a new driver came online — fetch their details
          return d
        }
        return { ...d, drivers: d.drivers.map((x) => (String(x.user) === u.user ? { ...x, location: u.location ?? x.location, locationAt: u.location ? new Date().toISOString() : x.locationAt, busyWith: u.busyWith ?? null } : x)) }
      })
    )
    return () => {
      clearInterval(refresh)
      clearInterval(clock)
      socket.close()
    }
  }, [load])

  const waiting = data.bookings.filter((b) => b.status === 'searching' || b.status === 'no_driver')
  const onTrip = data.bookings.filter((b) => !['searching', 'no_driver'].includes(b.status))
  const free = data.drivers.filter((d) => !d.busyWith)

  const tripColumns = [
    { key: 'code', header: 'Booking', render: (b) => (<div><p className="font-medium text-ink-900">{b.code}</p><p className="text-xs text-ink-500">{b.ambulanceTypeName}</p></div>) },
    { key: 'status', header: 'Status', render: (b) => <AmbStatus status={b.status} /> },
    { key: 'wait', header: 'Waiting', render: (b) => { const m = minutesSince(b.createdAt); return <span className={m >= 5 && b.status === 'searching' ? 'font-semibold text-danger' : ''}>{m} min</span> } },
    { key: 'pickup', header: 'Pickup → hospital', render: (b) => <span className="line-clamp-2 max-w-xs">{b.pickup?.address} → {b.hospital?.name || '—'}</span> },
    { key: 'patient', header: 'Patient', render: (b) => [b.patient?.name, b.patient?.condition].filter(Boolean).join(' · ') || '—' },
    { key: 'driver', header: 'Driver', render: (b) => (b.driverSnapshot?.name ? `${b.driverSnapshot.name} · ${b.driverSnapshot.plate}` : b.offer?.driver ? 'Offer sent…' : '—') },
    { key: 'open', header: <span className="sr-only">Open</span>, className: 'text-right', render: (b) => <Btn variant="secondary" onClick={() => setOpenId(b.id)}>{['searching', 'no_driver'].includes(b.status) ? 'Assign' : 'Open'}</Btn> },
  ]

  return (
    <>
      <PageHeader
        title="Live operations"
        description="Ambulance requests and drivers right now."
        actions={
          <div className="flex items-center gap-3">
            <span className={`flex items-center gap-1.5 text-sm ${connected ? 'text-success' : 'text-ink-400'}`}>
              <Radio size={15} /> {connected ? 'Live' : 'Reconnecting…'}
            </span>
            <Btn variant="secondary" icon={RefreshCw} onClick={load}>Refresh</Btn>
          </div>
        }
      />
      <Alert>{error}</Alert>
      <div className="mb-6 grid gap-4 sm:grid-cols-4">
        {[
          ['Waiting for a driver', waiting.length, waiting.some((b) => b.status === 'no_driver') ? 'text-danger' : ''],
          ['On a trip', onTrip.length, ''],
          ['Drivers online', data.drivers.length, ''],
          ['Free drivers', free.length, free.length === 0 && data.drivers.length ? 'text-warning' : ''],
        ].map(([label, value, tone]) => (
          <Card key={label} className="p-4">
            <p className="text-sm text-ink-500">{label}</p>
            <p className={`mt-1 font-display text-2xl font-bold tabular-nums ${tone || 'text-ink-900'}`}>{value}</p>
          </Card>
        ))}
      </div>

      <h2 className="mb-2 font-semibold text-ink-900">Needs a driver</h2>
      <DataTable columns={tripColumns} rows={waiting} empty="No one is waiting. 🚑" />
      <h2 className="mt-8 mb-2 font-semibold text-ink-900">Trips in progress</h2>
      <DataTable columns={tripColumns} rows={onTrip} empty="No trips in progress." />

      <h2 className="mt-8 mb-2 font-semibold text-ink-900">Drivers online</h2>
      <DataTable
        rowKey="user"
        rows={data.drivers}
        empty="No drivers online."
        columns={[
          { key: 'name', header: 'Driver', render: (d) => (<div><p className="font-medium text-ink-900">{d.name}</p><a className="text-xs text-brand-600 tabular-nums" href={`tel:${d.phone}`}>{d.phone}</a></div>) },
          { key: 'vehicle', header: 'Vehicle', render: (d) => `${String(d.ambulanceType || '').toUpperCase()} · ${d.plate || '—'}` },
          { key: 'state', header: 'Status', render: (d) => (d.busyWith ? <Badge tone="blue">Busy</Badge> : <Badge tone="green">Free</Badge>) },
          { key: 'gps', header: 'Last GPS', render: (d) => { const m = minutesSince(d.locationAt); return <span className={m == null || m > 3 ? 'text-warning' : ''}>{d.locationAt ? ago(d.locationAt) : 'No GPS yet'}</span> } },
          { key: 'pos', header: 'Position', render: (d) => (d.location?.lat != null ? <a className="text-brand-600" target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps?q=${d.location.lat},${d.location.lng}`}>Open map</a> : '—') },
          { key: 'since', header: 'Online since', render: (d) => formatDateTime(d.onlineSince) },
        ]}
      />
      {openId ? <AmbulanceBookingDetail id={openId} drivers={data.drivers} onClose={() => setOpenId(null)} onChanged={load} /> : null}
    </>
  )
}

const SERVICE_TABS = [
  { key: 'ambulance', label: 'Ambulance' },
  { key: 'medicine', label: 'Medicine' },
  { key: 'nursing', label: 'Nursing' },
  { key: 'lab', label: 'Lab' },
  { key: 'doctor', label: 'Doctor' },
  { key: 'blood', label: 'Blood' },
  { key: 'hospital', label: 'Hospital' },
]

/** Bookings & orders — one tab per service (ambulance Phase 5, medicine Phase 7, nursing Phase 8). */
export function BookingsPage() {
  const [service, setService] = useState('ambulance')
  const [status, setStatus] = useState('')
  const fetcher = useCallback((q) => ({ medicine: medicineOrdersApi, nursing: nursingBookingsApi, lab: labBookingsApi, doctor: doctorAppointmentsApi, blood: bloodRequestsApi, hospital: hospitalRequestsApi }[service] ?? operationsApi).list({ ...q, ...(status ? { status } : {}) }), [status, service])
  const list = useList(fetcher)
  const [openId, setOpenId] = useState(null)
  const tab = SERVICE_TABS.find((t) => t.key === service)
  const columns = useMemo(
    () => [
      { key: 'code', header: 'Booking', render: (b) => (<div><p className="font-medium text-ink-900">{b.code}</p><p className="text-xs text-ink-500">{formatDateTime(b.createdAt)}</p></div>) },
      { key: 'customer', header: 'Customer', render: (b) => (<div><p>{b.customer?.name || '—'}</p><p className="text-xs text-ink-500 tabular-nums">{b.customer?.phone}</p></div>) },
      { key: 'type', header: 'Type', render: (b) => b.ambulanceTypeName },
      { key: 'route', header: 'Pickup → hospital', render: (b) => <span className="line-clamp-2 max-w-xs">{b.pickup?.address} → {b.hospital?.name || '—'}</span> },
      { key: 'driver', header: 'Driver', render: (b) => b.driverSnapshot?.name || '—' },
      { key: 'fare', header: 'Fare', render: (b) => rupees(b.fare?.final ?? b.fare?.estimate) },
      { key: 'status', header: 'Status', render: (b) => <AmbStatus status={b.status} /> },
      { key: 'open', header: <span className="sr-only">Open</span>, className: 'text-right', render: (b) => <Btn variant="secondary" onClick={() => setOpenId(b.id)}>Open</Btn> },
    ],
    []
  )
  const medColumns = useMemo(
    () => [
      { key: 'code', header: 'Order', render: (o) => (<div><p className="font-medium text-ink-900">{o.code}</p><p className="text-xs text-ink-500">{formatDateTime(o.createdAt)}</p></div>) },
      { key: 'customer', header: 'Customer', render: (o) => (<div><p>{o.customer?.name || '—'}</p><p className="text-xs text-ink-500 tabular-nums">{o.customer?.phone}</p></div>) },
      { key: 'items', header: 'Items', render: (o) => <span className="line-clamp-2 max-w-xs">{o.items?.map((i) => `${i.name} ×${i.qty}`).join(', ')}{o.needsPrescription ? ' · Rx' : ''}</span> },
      { key: 'area', header: 'Deliver to', render: (o) => [o.address?.area, o.address?.city].filter(Boolean).join(', ') || '—' },
      { key: 'vendor', header: 'Pharmacy', render: (o) => o.vendorSnapshot?.name || '—' },
      { key: 'total', header: 'Total', render: (o) => `${rupees(o.totals?.total)} · ${o.paymentMethod === 'cod' ? 'COD' : 'Online'}` },
      { key: 'status', header: 'Status', render: (o) => <MedStatus status={o.status} /> },
      { key: 'open', header: <span className="sr-only">Open</span>, className: 'text-right', render: (o) => <Btn variant="secondary" onClick={() => setOpenId(o.id)}>Open</Btn> },
    ],
    []
  )
  const nurColumns = useMemo(
    () => [
      { key: 'code', header: 'Booking', render: (b) => (<div><p className="font-medium text-ink-900">{b.code}</p><p className="text-xs text-ink-500">{formatDateTime(b.createdAt)}</p></div>) },
      { key: 'customer', header: 'Customer', render: (b) => (<div><p>{b.customer?.name || '—'}</p><p className="text-xs text-ink-500 tabular-nums">{b.customer?.phone}</p></div>) },
      { key: 'service', header: 'Service', render: (b) => (<div><p>{b.service?.name}</p><p className="text-xs text-ink-500">{b.package?.label}</p></div>) },
      { key: 'patient', header: 'Patient', render: (b) => [b.patient?.name, b.patient?.age != null && `${b.patient.age} yrs`].filter(Boolean).join(', ') || '—' },
      { key: 'start', header: 'Starts', render: (b) => formatDateTime(b.startAt) },
      { key: 'caretaker', header: 'Caretaker', render: (b) => b.caretakerSnapshot?.name || '—' },
      { key: 'amount', header: 'Amount', render: (b) => `${rupees(b.amount)}${b.rating?.stars ? ` · ${b.rating.stars}★` : ''}` },
      { key: 'status', header: 'Status', render: (b) => <NurStatus status={b.status} /> },
      { key: 'open', header: <span className="sr-only">Open</span>, className: 'text-right', render: (b) => <Btn variant="secondary" onClick={() => setOpenId(b.id)}>Open</Btn> },
    ],
    []
  )
  const isMed = service === 'medicine'
  const isNur = service === 'nursing'
  const who = (b) => (<div><p>{b.customer?.name || '—'}</p><p className="text-xs text-ink-500 tabular-nums">{b.customer?.phone}</p></div>)
  const codeCell = (b) => (<div><p className="font-medium text-ink-900">{b.code}</p><p className="text-xs text-ink-500">{formatDateTime(b.createdAt)}</p></div>)
  const openCol = { key: 'open', header: <span className="sr-only">Open</span>, className: 'text-right', render: (b) => <Btn variant="secondary" onClick={() => setOpenId(b.id)}>Open</Btn> }
  // Phase 9 tabs: columns, statuses, search hint and detail dialog per service.
  const EXTRA = {
    lab: {
      statuses: LAB_STATUS,
      search: 'Search code, patient, test, agent',
      Detail: LabBookingDetail,
      columns: [
        { key: 'code', header: 'Booking', render: codeCell },
        { key: 'customer', header: 'Customer', render: who },
        { key: 'tests', header: 'Tests', render: (b) => <span className="line-clamp-2 max-w-xs">{b.items?.map((i) => i.name).join(', ')}</span> },
        { key: 'slot', header: 'Collection', render: (b) => `${b.slotDate} · ${b.slotLabel}` },
        { key: 'agent', header: 'Agent', render: (b) => b.agent?.name || '—' },
        { key: 'total', header: 'Total', render: (b) => `${rupees(b.totals?.total)}${b.payment?.status === 'paid' ? ' · paid' : ''}` },
        { key: 'status', header: 'Status', render: (b) => <LabStatus status={b.status} /> },
        openCol,
      ],
    },
    doctor: {
      statuses: DOC_STATUS,
      search: 'Search code, patient, doctor',
      Detail: DoctorAppointmentDetail,
      columns: [
        { key: 'code', header: 'Appointment', render: codeCell },
        { key: 'customer', header: 'Customer', render: who },
        { key: 'doctor', header: 'Doctor', render: (b) => (<div><p>{b.doctor?.name}</p><p className="text-xs text-ink-500">{b.mode === 'video' ? 'Video' : 'Clinic'}</p></div>) },
        { key: 'when', header: 'When', render: (b) => formatDateTime(b.startAt) },
        { key: 'total', header: 'Fee', render: (b) => `${rupees(b.total)}${b.payment?.status === 'paid' ? ' · paid' : ''}` },
        { key: 'status', header: 'Status', render: (b) => <DocStatus status={b.status} /> },
        openCol,
      ],
    },
    blood: {
      statuses: BLOOD_STATUS,
      search: 'Search code, patient, hospital, bank, group',
      Detail: BloodRequestDetail,
      columns: [
        { key: 'code', header: 'Request', render: codeCell },
        { key: 'customer', header: 'Requester', render: who },
        { key: 'need', header: 'Needed', render: (b) => (<div><p className="font-medium">{b.units} × {b.group}</p><p className="text-xs text-ink-500">{b.component}</p></div>) },
        { key: 'urgency', header: 'Urgency', render: (b) => <span className={b.urgency === 'Critical' ? 'font-semibold text-danger' : ''}>{b.urgency}</span> },
        { key: 'bank', header: 'Bank', render: (b) => b.bank?.name },
        { key: 'hospital', header: 'Hospital', render: (b) => b.hospital },
        { key: 'status', header: 'Status', render: (b) => <BloodStatus status={b.status} /> },
        openCol,
      ],
    },
    hospital: {
      statuses: HOSPITAL_STATUS,
      search: 'Search code, patient, hospital, speciality, card number',
      Detail: HospitalRequestDetail,
      columns: [
        { key: 'code', header: 'Request', render: codeCell },
        { key: 'customer', header: 'Patient', render: who },
        { key: 'who', header: 'Admission for', render: (b) => (<div><p className="font-medium">{b.patient?.name}</p><p className="text-xs text-ink-500">{b.speciality || 'General'}</p></div>) },
        { key: 'urgency', header: 'Urgency', render: (b) => <span className={b.urgency === 'Emergency' ? 'font-semibold text-danger' : ''}>{b.urgency}</span> },
        { key: 'hospital', header: 'Hospital', render: (b) => b.hospitalSnapshot?.name },
        { key: 'when', header: 'Admit on', render: (b) => b.response?.admitDate || b.preferredDate || '—' },
        { key: 'status', header: 'Status', render: (b) => <HospitalStatus status={b.status} /> },
        openCol,
      ],
    },
  }
  const extra = EXTRA[service]
  const changeService = (s) => {
    setService(s)
    setStatus('')
    setOpenId(null)
  }
  return (
    <>
      <PageHeader title="Bookings & orders" description="Every booking across services. Every service in one place: ambulance, medicine, nursing, lab, doctor, blood and hospital admissions." />
      <Tabs value={service} onChange={changeService} tabs={SERVICE_TABS.map((t) => ({ key: t.key, label: t.label }))} />
      {tab.phase ? (
        <Card className="px-6 py-14 text-center text-sm text-ink-500">{tab.label} orders arrive in Phase {tab.phase}.</Card>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap gap-2">
            <SearchBox value={list.search} onChange={list.setSearch} placeholder={extra ? extra.search : isMed ? 'Search code, medicine, address, pharmacy' : isNur ? 'Search code, patient, service, caretaker' : 'Search code, patient, address, driver'} />
            <select aria-label="Status" className="h-9 rounded-lg border border-ink-200 bg-white px-2 text-sm" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All statuses</option>
              <option value="active">Active now</option>
              {isNur ? <option value="reviews">With a review</option> : null}
              {Object.entries(extra ? extra.statuses : isMed ? MED_STATUS : isNur ? NUR_STATUS : AMB_STATUS).map(([k, [label]]) => <option key={k} value={k}>{label}</option>)}
            </select>
          </div>
          <DataTable columns={extra ? extra.columns : isMed ? medColumns : isNur ? nurColumns : columns} rows={list.rows} loading={list.loading} error={list.error} meta={list.meta} page={list.page} onPage={list.setPage} empty="No bookings yet." />
        </>
      )}
      {openId && isMed ? <MedicineOrderDetail id={openId} onClose={() => setOpenId(null)} onChanged={list.reload} /> : null}
      {openId && isNur ? <NursingBookingDetail id={openId} onClose={() => setOpenId(null)} onChanged={list.reload} /> : null}
      {openId && extra ? <extra.Detail id={openId} onClose={() => setOpenId(null)} onChanged={list.reload} /> : null}
      {openId && !isMed && !isNur && !extra ? <AmbulanceBookingDetail id={openId} onClose={() => setOpenId(null)} onChanged={list.reload} /> : null}
    </>
  )
}
