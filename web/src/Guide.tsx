import { personalKey } from './router'
import { useEffect, useRef, useState } from 'react'
import { ArrowUp, BookOpen, MapPin, MessageCirclePlus, Sparkles } from 'lucide-react'
import { active, api, Back, current, Listen, photos, Sources, useApp } from './shared'
import type { GuideReply } from './models'
type Entry = { role: 'user' | 'assistant'; content: string; reply?: GuideReply }

export function Guide({ focus }: { focus?: string }) {
  const { s, t, ex, lang, open, toast } = useApp()
  const [messages, add] = useState<Entry[]>([]),
    [question, type] = useState(''),
    [pending, wait] = useState(false)
  const scroll = useRef<HTMLDivElement>(null)
  const activeStop = current(active(s))?.exhibitId
  const id = focus || activeStop
  const item = id ? ex(id) : null
  const last = messages.at(-1)?.reply
  const suggestions = last?.suggestions || [
    ...(item ? [t('What should I look for here?', 'ماذا ألاحظ هنا؟')] : []),
    t('Who was Tutankhamun?', 'من هو توت عنخ آمون؟'),
    t('What is an ankh?', 'ما هو العنخ؟'),
    t('How do hieroglyphs work?', 'كيف تعمل الهيروغليفية؟'),
  ]
  useEffect(() => {
    if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight
  }, [messages, pending])
  async function submit(text: string) {
    const value = text.trim()
    if (!value || pending) return
    const history = messages.slice(-6).map(({ role, content }) => ({ role, content }))
    wait(true)
    type('')
    const thread: Entry[] = [...messages, { role: 'user', content: value }]
    add(thread)
    try {
      const reply = await api<GuideReply>('guide', { exhibitId: id || null, question: value, history })
      add([...thread, { role: 'assistant', content: reply.text, reply }])
    } catch (error) {
      toast((error as Error).message)
      add(messages)
      type(value)
    } finally {
      wait(false)
    }
  }
  return (
    <div className="guide-page">
      {activeStop && <Back to="quest">{t('Return to quest', 'العودة للمغامرة')}</Back>}
      <section className="panel chat">
        <div className="line spread chat-heading">
          <div className="line">
            <Sparkles />
            <h2>{t('AI guide', 'المرشد الذكي')}</h2>
          </div>
          <button
            className="link"
            disabled={pending || !messages.length}
            onClick={() => {
              add([])
              type('')
            }}
          >
            <MessageCirclePlus />
            {t('New chat', 'محادثة جديدة')}
          </button>
        </div>
        {item && (
          <button className="context" onClick={() => open({ item })}>
            <img src={photos(item.id)} alt="" className={item.id} />
            <MapPin />
            {item.name[lang]}
          </button>
        )}
        <div className="thread" ref={scroll} role="log">
          {!messages.length ? (
            <div className="intro">
              <div className="medal">
                <Sparkles />
              </div>
              <h1>{t('What are you curious about?', 'ما الذي يثير فضولك؟')}</h1>
              <p>
                {t(
                  'Ask about ancient Egypt, its people or an object in the collection. I use a curated library of museum sources.',
                  'اسأل عن مصر القديمة أو شعبها أو إحدى القطع الأثرية. أعتمد على مصادر متحفية مختارة.',
                )}
              </p>
            </div>
          ) : (
            messages.map((msg, i) => (
              <div key={i} className={'bubble ' + msg.role}>
                <div dir="auto">{msg.content}</div>
                {msg.reply && (
                  <>
                    <Sources items={msg.reply.sources} />
                    <div className="line wrap">
                      <Listen text={msg.content} />
                      {msg.reply.exhibitId && (
                        <button
                          className="link"
                          onClick={() => open({ item: ex(msg.reply!.exhibitId!) })}
                        >
                          <BookOpen />
                          {ex(msg.reply.exhibitId).name[lang]}
                        </button>
                      )}
                      <small>
                        {msg.reply.mode === 'llm'
                          ? t('AI-assisted', 'بمساعدة الذكاء الاصطناعي')
                          : t('Local guide', 'الدليل المحلي')}
                      </small>
                    </div>
                  </>
                )}
              </div>
            ))
          )}
          {pending && (
            <div className="bubble assistant muted">
              {t('Checking museum sources…', 'جارٍ مراجعة المصادر…')}
            </div>
          )}
        </div>
        <div className="composer">
          <div className="filters">
            {suggestions.map((q) => (
              <button key={q} className="chip" onClick={() => submit(q)} disabled={pending}>
                {q}
              </button>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              submit(question)
            }}
          >
            <input
              dir="auto"
              value={question}
              onChange={(e) => type(e.target.value)}
              maxLength={800}
              aria-label={t('Your question', 'سؤالك')}
              placeholder={t('Ask about ancient Egypt…', 'اسأل عن مصر القديمة…')}
            />
            <button
              className="round"
              aria-label={t('Send', 'إرسال')}
              disabled={!question.trim() || pending}
            >
              <ArrowUp />
            </button>
          </form>
          <small>
            {personalKey() ? t('Personal key enabled. Avoid sharing personal details.', 'مفتاحك مفعّل. تجنب مشاركة المعلومات الشخصية.') : t(
              'Add your own OpenRouter key in Profile for AI assistance. Avoid personal details.',
              'للمساعدة الذكية أضف مفتاح OpenRouter الخاص بك من ملفك الشخصي. تجنب البيانات الشخصية.',
            )}
          </small>
        </div>
      </section>
    </div>
  )
}
