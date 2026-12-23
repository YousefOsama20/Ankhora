import { useState } from 'react'
import { Sparkles } from 'lucide-react'
import { useApp } from './shared'
import { personalKey, setPersonalKey } from './router'

export function KeySetup({ welcome = false }: { welcome?: boolean }) {
  const { t, s, toast } = useApp()
  const [hidden, hide] = useState(() => {
    try {
      return welcome && !!localStorage.getItem('ankhora.setup')
    } catch {
      return false
    }
  })
  const [connected, setConnected] = useState(!!personalKey())
  const [editing, edit] = useState(false)
  const [value, setValue] = useState('')
  const [error, warn] = useState(false)
  if (!window.isSecureContext || s.profile.age === 'child' || hidden || (welcome && personalKey()))
    return null
  function finish() {
    setConnected(!!personalKey())
    setValue('')
    warn(false)
    edit(false)
    hide(welcome)
    try {
      localStorage.setItem('ankhora.setup', 'done')
    } catch {}
  }
  function connect() {
    if (!/^sk-or-v1-[a-f0-9]{64}$/.test(value.trim())) {
      warn(true)
      return
    }
    setPersonalKey(value.trim())
    finish()
    toast(t('Key set for this tab.', 'تم ضبط المفتاح لهذا التبويب.'))
  }
  return (
    <div className="account-callout router-setup">
      <div className="line spread wrap">
        <b className="line">
          <Sparkles />
          {t('AI guide · OpenRouter', 'المرشد الذكي · OpenRouter')}
        </b>
        {!editing && (
          <div className="line wrap">
            {connected ? (
              <button
                type="button"
                className="link"
                onClick={() => {
                  setPersonalKey('')
                  finish()
                  toast(t('Key removed', 'تم حذف المفتاح'))
                }}
              >
                {t('Remove key', 'حذف المفتاح')}
              </button>
            ) : (
              <button type="button" className="link" onClick={() => edit(true)}>
                {t('Add my API key', 'أضف مفتاحي')}
              </button>
            )}
            {welcome && (
              <button type="button" className="link" onClick={finish}>
                {t('Skip', 'تخطي')}
              </button>
            )}
          </div>
        )}
      </div>
      {editing ? (
        <>
          <p>
            {t(
              'Use your own key. It clears on reload or close. Eligible questions, museum excerpts and route choices go to OpenRouter using a free model.',
              'استخدم مفتاحك الشخصي. يُمسح عند إعادة تحميل الصفحة أو إغلاقها. تُرسل الأسئلة المؤهلة ومقتطفات المتحف وخيارات المسار إلى نموذج مجاني عبر OpenRouter.',
            )}
          </p>
          <input
            aria-label="OpenRouter API key"
            dir="ltr"
            type="password"
            placeholder="sk-or-v1-…"
            autoComplete="off"
            value={value}
            onChange={(e) => {
              warn(false)
              setValue(e.target.value)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                connect()
              }
            }}
          />
          {error && (
            <p className="warning" role="alert">
              {t(
                'Check the full OpenRouter key and try again.',
                'تأكد من نسخ مفتاح OpenRouter بالكامل.',
              )}
            </p>
          )}
          <div className="line wrap">
            <button className="btn primary" type="button" onClick={connect}>
              {t('Use in this tab', 'استخدم في هذا التبويب')}
            </button>
            <a
              className="link"
              href="https://openrouter.ai/settings/keys"
              target="_blank"
              rel="noreferrer"
            >
              {t('Get a key', 'احصل على مفتاح')}
            </a>
            <button className="link" type="button" onClick={finish}>
              {t('Cancel', 'إلغاء')}
            </button>
          </div>
        </>
      ) : (
        <p className="small muted">
          {personalKey()
            ? t('Personal key set until reload or close.', 'المفتاح مفعّل حتى الإغلاق أو إعادة التحميل.')
            : t(
                'Optional. Explore with the local guide or add your key for AI assistance.',
                'اختياري. استخدم الدليل المحلي أو أضف مفتاحك للمساعدة الذكية.',
              )}
        </p>
      )}
    </div>
  )
}
