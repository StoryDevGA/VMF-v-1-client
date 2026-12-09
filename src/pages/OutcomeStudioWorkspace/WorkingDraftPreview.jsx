import { ButtonGroup } from '../../components/Button'
import { Spinner } from '../../components/Spinner'
import { Status } from '../../components/Status'
import { TabView } from '../../components/TabView'
import './OutcomeStudioWorkspace.css'

// Presentation only: callers own permissions, data and all action handlers.
export function WorkingDraftRow({ title, children, actions }) {
  return (
    <li>
      <div><h3>{title}</h3>{children}</div>
      <ButtonGroup align="end">{actions}</ButtonGroup>
    </li>
  )
}

export default function WorkingDraftPreview({
  title,
  loading = false,
  hasError = false,
  available = false,
  activeTab,
  onTabChange,
  content,
  governance,
  error,
  showCompare = false,
  compare,
  compareDisabled = true,
}) {
  return (
    <section className="outcome-studio-workspace__preview" aria-label="Outcome Studio working draft preview">
      <div className="outcome-studio-workspace__panel-heading">
        <div><h3>Working Draft Preview</h3><p>{title}</p></div>
        {loading ? <Spinner size="sm" aria-label="Loading working draft preview" /> : (
          <Status variant={hasError ? 'error' : available ? 'success' : 'neutral'} size="sm">
            {hasError ? 'Unavailable' : available ? 'Available' : 'Not loaded'}
          </Status>
        )}
      </div>
      <TabView
        activeTab={activeTab}
        onTabChange={onTabChange}
        className="outcome-studio-workspace__draft-view-tabs"
        aria-label="Working draft views"
      >
        <TabView.Tab label="Content">{error || content}</TabView.Tab>
        <TabView.Tab label="Governance">{error || governance}</TabView.Tab>
        {showCompare && <TabView.Tab label="Compare" disabled={compareDisabled}>{error || compare}</TabView.Tab>}
      </TabView>
    </section>
  )
}
