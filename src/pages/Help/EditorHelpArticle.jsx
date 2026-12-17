import { useEffect, useState, useSyncExternalStore } from 'react'
import { useDispatch } from 'react-redux'
import { baseQueryWithReauth } from '../../store/api/baseApi.js'
import { getSessionRevision, subscribeToSession } from '../../utils/tokenStorage.js'
import { Link } from '../../components/Link'
import { renderSafeMarkdown, renderSafeInlineMarkdown } from '../../utils/safeMarkdown.jsx'
import './Help.css'

const articles = new Set(['framework-package-editor', 'ui-contract-editor', 'discovery-evidence-readiness'])

export default function EditorHelpArticle({ slug, href }) {
  const session = useSyncExternalStore(subscribeToSession, getSessionRevision)
  if (!articles.has(slug)) return <p role="status">Help article unavailable</p>
  return <Article key={session + ':' + slug} slug={slug} href={href} />
}

function Article({ slug, href }) {
  const dispatch = useDispatch()
  const [source, setSource] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const load = async () => {
      try {
        const result = await baseQueryWithReauth({
          url: '/super-admin/runtime-control/editor-help/' + slug, cache: 'no-store',
        }, { dispatch, signal }, { maxRetries: 0 })
        const article = result.data?.data
        if (!signal.aborted) setSource(article?.slug === slug && typeof article.source === 'string' ? article.source : '')
      } catch {
        if (!signal.aborted) setSource('')
      }
    }
    load()
    return () => controller.abort()
  }, [dispatch, slug])
  if (source === null) return <p role="status">Loading Help...</p>
  if (!source) return <p role="status">Help article unavailable</p>
  const renderInline = text => String(text).split(/(!?\[[^\]\n]+\]\([^) \n]+\))/g).map((token, index) => {
    const match = token.match(/^\[([^\]]+)\]\(([a-z-]+)\.md\)$/)
    return match && articles.has(match[2])
      ? <Link key={index} to={href(match[2])}>{match[1]}</Link>
      : renderSafeInlineMarkdown(token)
  })
  return (
    <section className="help__article" aria-label={source.split(/\r?\n/)[0].slice(2) + ' Help article'}>
      {renderSafeMarkdown(source, { headingOffset: 1, renderInline })}
    </section>
  )
}

