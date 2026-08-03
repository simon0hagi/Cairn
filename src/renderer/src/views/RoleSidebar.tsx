//
//  RoleSidebar.tsx
//  Cairn
//
//  Die linke Spalte zeigt die Rollen, die im Modul tatsächlich vorkommen —
//  nicht alle denkbaren. Reihenfolge nach der Rollenordnung: erst der Lernstoff.
//
//  Jede Rolle trägt ihren eigenen Ton in einer getönten Fläche. Die Farbe ist
//  Beiwerk, nie Träger einer Information: neben dem Symbol steht immer der
//  Name, rechts immer die Zahl.
//

import type { ReactNode } from 'react'

import {
  sectionDocumentCount,
  sectionFileCount,
  type RoleSection
} from '@shared/document'
import { formatBytes, formatDocuments, formatFiles, formatMoment } from '@shared/format'
import { allDocuments, type StudyModule } from '@shared/module'
import { roleDisplayName, roleIsMaterial, roleSortOrder, type Role } from '@shared/role'
import { isDone, isPending, openTaskCount } from '@shared/state'

import { useModuleState } from '../moduleState'
import { CountBadge, MetaRow, TintedIcon } from './Theme'
import { CircleCheck, Flag, LayoutGrid, Package, roleIcon, type IconComponent } from './icons'

export type RoleSelection = 'all' | 'flagged' | 'done' | Role

export default function RoleSidebar({
  module,
  selection,
  onSelect
}: {
  module: StudyModule
  selection: RoleSelection
  onSelect: (selection: RoleSelection) => void
}): ReactNode {
  const moduleState = useModuleState()
  const ordered = [...module.sections].sort((lhs, rhs) => roleSortOrder(lhs.role) - roleSortOrder(rhs.role))
  const material = ordered.filter((section) => roleIsMaterial(section.role))
  const auxiliary = ordered.filter((section) => !roleIsMaterial(section.role))
  const totalDocuments = ordered.reduce((sum, section) => sum + sectionDocumentCount(section), 0)
  const roleSummary = ordered.length === 1 ? '1 Rolle' : `${ordered.length} Rollen`

  const pending = allDocuments(module).filter((document) => isPending(moduleState.entry(document.id)))
  const openTasks = pending.reduce((sum, document) => sum + openTaskCount(moduleState.entry(document.id)), 0)
  const done = allDocuments(module).filter((document) => isDone(moduleState.entry(document.id)))

  return (
    <nav className="sidebar column-background">
      <div className="sidebar-scroll">
        <SidebarRow
          icon={LayoutGrid}
          title="Alle"
          subtitle={ordered.length > 0 ? roleSummary : undefined}
          tint="tint-accent"
          count={totalDocuments}
          isSelected={selection === 'all'}
          title2={`${formatDocuments(totalDocuments)} im gesamten Modul`}
          onSelect={() => onSelect('all')}
        />

        {pending.length > 0 || selection === 'flagged' ? (
          <SidebarRow
            icon={Flag}
            title="Vorgemerkt"
            subtitle={openTasks > 0 ? (openTasks === 1 ? '1 offene Aufgabe' : `${openTasks} offene Aufgaben`) : undefined}
            tint="tint-annotated"
            count={pending.length}
            isSelected={selection === 'flagged'}
            title2={`${formatDocuments(pending.length)} auf der Merkliste`}
            onSelect={() => onSelect('flagged')}
          />
        ) : null}

        {done.length > 0 || selection === 'done' ? (
          <SidebarRow
            icon={CircleCheck}
            title="Erledigt"
            subtitle={
              totalDocuments > 0 ? `${Math.round((done.length / totalDocuments) * 100)} % des Moduls` : undefined
            }
            tint="tint-solution"
            count={done.length}
            isSelected={selection === 'done'}
            title2={`${formatDocuments(done.length)} als erledigt gemerkt`}
            onSelect={() => onSelect('done')}
          />
        ) : null}

        <RoleGroup label="Lernstoff" sections={material} selection={selection} onSelect={onSelect} />
        <RoleGroup label="Weiteres" sections={auxiliary} selection={selection} onSelect={onSelect} />
      </div>

      <footer className="sidebar-footer bar-surface" title={module.path}>
        <div className="divider" />
        <div className="sidebar-footer-body">
          <TintedIcon icon={Package} tint="tint-accent" size={26} />
          <div className="sidebar-footer-text">
            <div className="sidebar-footer-name truncate">{module.name}</div>
            <MetaRow items={[formatFiles(module.fileCount), formatBytes(module.byteSize)]} />
            <div className="sidebar-footer-time truncate">Gelesen {formatMoment(module.scannedAt)}</div>
          </div>
        </div>
      </footer>
    </nav>
  )
}

function RoleGroup({
  label,
  sections,
  selection,
  onSelect
}: {
  label: string
  sections: RoleSection[]
  selection: RoleSelection
  onSelect: (selection: RoleSelection) => void
}): ReactNode {
  if (sections.length === 0) return null
  return (
    <section className="sidebar-group">
      <div className="sidebar-group-label">{label}</div>
      {sections.map((section) => (
        <SidebarRow
          key={section.role}
          icon={roleIcon(section.role)}
          title={roleDisplayName(section.role)}
          tint={`tint-${section.role}`}
          count={sectionDocumentCount(section)}
          isSelected={selection === section.role}
          title2={`${formatDocuments(sectionDocumentCount(section))} · ${formatFiles(sectionFileCount(section))}`}
          onSelect={() => onSelect(section.role)}
        />
      ))}
    </section>
  )
}

/// Eine Zeile der Seitenleiste: getöntes Symbol, Name, Zähler. Mit Untertitel
/// wird sie zweizeilig — das hebt den Eintrag „Alle" von den Rollen ab.
function SidebarRow({
  icon,
  title,
  subtitle,
  tint,
  count,
  isSelected,
  title2,
  onSelect
}: {
  icon: IconComponent
  title: string
  subtitle?: string
  tint: string
  count: number
  isSelected: boolean
  title2: string
  onSelect: () => void
}): ReactNode {
  return (
    <button
      className={`sidebar-row${isSelected ? ' is-selected' : ''}${subtitle ? ' is-tall' : ''}`}
      title={title2}
      aria-current={isSelected}
      onClick={onSelect}
    >
      <TintedIcon icon={icon} tint={tint} size={subtitle ? 26 : 22} isFilled={isSelected} />
      <span className="sidebar-row-text">
        <span className="sidebar-row-title truncate">{title}</span>
        {subtitle ? <span className="sidebar-row-subtitle truncate">{subtitle}</span> : null}
      </span>
      <CountBadge value={count} />
    </button>
  )
}
