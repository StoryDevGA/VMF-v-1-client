import { MdArrowBack } from 'react-icons/md'
import { Button } from '../../components/Button'
import { TabView } from '../../components/TabView'
import './OutcomeStudioWorkspace.css'

export default function OutcomeStudioLayout({ onReturn, children }) {
  return (
    <section className="outcome-studio-workspace">
      <header className="outcome-studio-workspace__header">
        <div>
          <p className="outcome-studio-workspace__kicker">Customer workspace</p>
          <h1>Outcome Studio</h1>
          <p>Shape, review, and approve business deliverables using verified information.</p>
        </div>
        <Button variant="outline" size="sm" leftIcon={<MdArrowBack aria-hidden="true" />} onClick={onReturn}>Execution Workspace</Button>
      </header>
      {children}
    </section>
  )
}

export function OutcomeStudioSections({ activeTab, onTabChange, defaultActiveTab = 0, conversation, workingDrafts, approvedOutputs }) {
  return (
    <div className="outcome-studio-workspace__main">
      <TabView activeTab={activeTab} onTabChange={onTabChange} defaultActiveTab={defaultActiveTab} aria-label="Outcome Studio sections">
        <TabView.Tab label="Conversation">{conversation}</TabView.Tab>
        <TabView.Tab label="Working Drafts">{workingDrafts}</TabView.Tab>
        <TabView.Tab label="Approved Outputs">{approvedOutputs}</TabView.Tab>
      </TabView>
    </div>
  )
}
