import { lazy, Suspense } from 'react'
import { useLocation } from 'react-router-dom'
import { Link } from '../../components/Link'

const EditorHelpArticle = lazy(() => import('./EditorHelpArticle'))

// Only mounted within the two protected Runtime Control editors.
export default function EditorHelp({ topic, label }) {
  const { search, hash } = useLocation()
  const href = slug => ({ search, hash: slug ? '#editor-help-' + slug : '' })
  if (!hash.startsWith('#editor-help-')) return <Link to={href(topic)}>{label}</Link>
  return (
    <aside className="help" aria-label="Super Admin editor Help">
      <Link to={href()}>Close Help</Link>
      <Suspense fallback={<p role="status">Loading Help...</p>}>
        <EditorHelpArticle slug={hash.slice('#editor-help-'.length)} href={href} />
      </Suspense>
    </aside>
  )
}
