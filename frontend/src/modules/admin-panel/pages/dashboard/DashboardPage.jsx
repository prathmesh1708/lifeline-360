import { useEffect, useState } from 'react'
import { Ambulance, FileCheck2, HeartHandshake, Pill, UserPlus, Users, ShieldCheck } from 'lucide-react'
import { useAdminAuth } from '../../context/AuthContext'
import { dashboardApi } from '../../services/adminApi'
import { Alert, Card, PageHeader, Spinner, formatDateTime } from '../../components/common/ui'

function Stat({ icon: Icon, label, value }) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2 text-sm text-ink-500">
        <Icon size={16} aria-hidden="true" />
        {label}
      </div>
      <p className="mt-2 font-display text-2xl font-bold text-ink-900 tabular-nums">{value.toLocaleString('en-IN')}</p>
    </Card>
  )
}

export default function DashboardPage() {
  const { admin } = useAdminAuth()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    dashboardApi
      .summary()
      .then((res) => setData(res.data))
      .catch((err) => setError(err.message))
  }, [])

  return (
    <>
      <PageHeader
        title={`Welcome, ${admin?.name?.split(' ')[0] ?? ''}`}
        description="Bookings, revenue and service analytics appear here as each phase goes live."
      />
      <Alert>{error}</Alert>
      {!data && !error ? <Spinner /> : null}
      {data ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <Stat icon={Users} label="Customers" value={data.users.customers} />
            <Stat icon={Ambulance} label="Drivers" value={data.users.drivers} />
            <Stat icon={Pill} label="Medicine vendors" value={data.users.vendors} />
            <Stat icon={HeartHandshake} label="Caretakers" value={data.users.caretakers} />
            <Stat icon={UserPlus} label="New sign-ups (24 h)" value={data.users.newToday} />
            <Stat icon={ShieldCheck} label="Active admin staff" value={data.staff} />
            <Stat icon={FileCheck2} label="Partners waiting for KYC" value={data.kycPending ?? 0} />
          </div>
          <Card className="mt-6">
            <h2 className="border-b border-ink-100 px-4 py-3 font-semibold text-ink-900">Recent admin activity</h2>
            {data.recentActivity.length ? (
              <ul className="divide-y divide-ink-100">
                {data.recentActivity.map((item) => (
                  <li key={item._id} className="flex justify-between gap-4 px-4 py-2.5 text-sm">
                    <span>
                      <span className="font-medium text-ink-900">{item.actorName || 'System'}</span>{' '}
                      <span className="text-ink-600">{item.action}</span>
                    </span>
                    <span className="shrink-0 text-ink-500">{formatDateTime(item.createdAt)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-4 py-6 text-sm text-ink-500">No activity yet.</p>
            )}
          </Card>
        </>
      ) : null}
    </>
  )
}
