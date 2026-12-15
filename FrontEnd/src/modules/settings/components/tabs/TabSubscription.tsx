import type { FC } from 'react'
import { Badge } from '@/shared/components/ui/Badge'
import { useSessionStore } from '@/shared/state/useSessionStore'
import '@/modules/settings/SettingsPage.css'

const SAAS_ROADMAP_PLANS = [
  {
    code: 'INTERNAL',
    name: 'INNOV Interno (Operación Actual)',
    priceLabel: 'Uso propio · Sin cobro',
    description:
      'Instancia dedicada para INNOV Company con todos los módulos CRM, Comercial, Proyectos, Caja ARS/USD, Tareas, Documentos y Reportes.',
    limits: 'Clientes, proyectos y usuarios ilimitados para operación interna.',
    isCurrent: true,
  },
  {
    code: 'STARTER',
    name: 'Plan Starter SaaS (Futuro)',
    priceLabel: 'Pendiente de definición comercial',
    description: 'Pensado para estudios y freelancers: CRM, presupuestos PDF, proyectos y caja.',
    limits: 'Hasta 3 usuarios · 1 empresa aislada por RLS.',
    isCurrent: false,
  },
  {
    code: 'PRO',
    name: 'Plan Estudio / Pro SaaS (Futuro)',
    priceLabel: 'Pendiente de definición comercial',
    description: 'Multiusuario con roles avanzados, portal documental, auditoría completa y backups.',
    limits: 'Hasta 15 usuarios · Múltiples cuentas ARS/USD.',
    isCurrent: false,
  },
]

export const TabSubscription: FC = () => {
  const company = useSessionStore(s => s.session?.company)

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-4)' }}>
        <div>
          <h3 className="settings-section-title" style={{ marginBottom: '0.25rem' }}>
            Estructura SaaS Multiempresa y Planes
          </h3>
          <p style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-tertiary)' }}>
            Cobros SaaS desactivados en esta etapa (uso interno de {company?.name ?? 'INNOV Company'}).
            La arquitectura multiempresa (`empresa_id` + RLS) ya está preparada para escalar a producto.
          </p>
        </div>
        <Badge label="Etapa 1: Uso Interno" variant="accent" />
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(16rem, 1fr))',
          gap: 'var(--space-4)',
        }}
      >
        {SAAS_ROADMAP_PLANS.map(plan => (
          <div
            key={plan.code}
            style={{
              background: 'var(--color-bg-base)',
              padding: 'var(--space-5)',
              borderRadius: 'var(--radius-lg)',
              border: plan.isCurrent
                ? '0.0625rem solid var(--color-accent-light)'
                : '0.0625rem solid var(--color-border)',
              display: 'flex',
              flexDirection: 'column',
              gap: 'var(--space-3)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 'var(--font-size-xs)', fontFamily: 'var(--font-family-mono)', color: 'var(--color-accent-light)' }}>
                {plan.code}
              </span>
              <Badge
                label={plan.isCurrent ? 'Activo Interno' : 'Estructura Futura'}
                variant={plan.isCurrent ? 'success' : 'neutral'}
              />
            </div>
            <div style={{ fontSize: 'var(--font-size-md)', fontWeight: 'var(--font-weight-bold)' }}>
              {plan.name}
            </div>
            <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-secondary)' }}>
              {plan.description}
            </div>
            <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-tertiary)', marginTop: 'auto' }}>
              {plan.limits} · <strong>{plan.priceLabel}</strong>
            </div>
          </div>
        ))}
      </div>
    </>
  )
}
