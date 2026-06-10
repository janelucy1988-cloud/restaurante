import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { db, rtdb } from '../lib/firebase'
import { collection, getDocs } from 'firebase/firestore'
import { ref, push } from 'firebase/database'
import { useToast, useSession } from '../components/Layout'
import { esSoloBebidas } from '../lib/utils'

const DEFAULT_MENU = {}

export default function Pedido() {
  const session = useSession()
  const restoId = session?.restoId
  const { mesa } = useParams()
  const navigate = useNavigate()
  const showToast = useToast()
  const [menu, setMenu] = useState(null)
  const [carrito, setCarrito] = useState({})  // { id: qty }
  const [extras, setExtras] = useState('')
  const [extrasPrice, setExtrasPrice] = useState('')
  const [sending, setSending] = useState(false)

  useEffect(() => {
    async function loadMenu() {
      try {
        const snap = await getDocs(collection(db, 'restaurantes', restoId, 'menu'))
        if (snap.empty) { setMenu(DEFAULT_MENU); return }
        const byCategory = {}
        snap.forEach(doc => {
          const d = doc.data()
          if (!byCategory[d.category]) byCategory[d.category] = []
          byCategory[d.category].push({ id:doc.id, name:d.name, price:d.price, category:d.category })
        })
        setMenu(Object.keys(byCategory).length ? byCategory : DEFAULT_MENU)
      } catch { setMenu(DEFAULT_MENU) }
    }
    loadMenu()
  }, [])

  const setQty = (id, delta) => {
    setCarrito(prev => {
      const next = Math.max(0, (prev[id] || 0) + delta)
      const updated = { ...prev }
      if (next === 0) delete updated[id]
      else updated[id] = next
      return updated
    })
  }

  const totalItems = Object.values(carrito).reduce((a,b) => a+b, 0)

  const totalPrice = (() => {
    let t = 0
    if (menu) {
      Object.entries(carrito).forEach(([id, qty]) => {
        for (const items of Object.values(menu)) {
          const item = items.find(i => i.id === id)
          if (item) { t += item.price * qty; break }
        }
      })
    }
    if (extrasPrice) t += parseFloat(extrasPrice) || 0
    return t
  })()

  const canSend = totalItems > 0 || extras.trim()

  const enviar = async () => {
    if (!canSend || sending) return
    setSending(true)
    try {
      // Build items array preserving correct qty
      const itemsArr = []
      if (menu) {
        Object.entries(carrito).forEach(([id, qty]) => {
          for (const items of Object.values(menu)) {
            const item = items.find(i => i.id === id)
            if (item) {
              itemsArr.push({ id: item.id, name: item.name, price: item.price, qty, category: item.category || '' })
              break
            }
          }
        })
      }
      const BEBIDAS = ['bebidas', 'bebida', 'drinks', 'drink']
      const soloBebidas = esSoloBebidas(itemsArr)
      await push(ref(rtdb, `${restoId}/pedidos_activos`), {
        mesa: parseInt(mesa),
        items: itemsArr,
        extras: extras.trim(),
        extrasPrice: parseFloat(extrasPrice) || 0,
        status: soloBebidas ? 'listo' : 'pending',
        soloBebidas,
        timeISO: new Date().toISOString(),
      })
      showToast(`✅ Pedido enviado — Mesa ${mesa}`)
      navigate('/mesas')
    } catch {
      showToast('Error al enviar', 'error')
    }
    setSending(false)
  }

  return (
    <div style={{ minHeight:'100vh', background:'var(--bg)', paddingBottom:130 }}>
      <div className="page-header">
        <button onClick={() => navigate('/mesas')}
          style={{ background:'none', border:'none', color:'var(--accent)',
            fontSize:26, cursor:'pointer', marginRight:12, lineHeight:1 }}>←</button>
        <span className="page-title">MESA {mesa}</span>
        <span style={{ fontFamily:'var(--mono)', fontSize:14, color:'var(--accent)', fontWeight:700 }}>
          S/ {totalPrice.toFixed(2)}
        </span>
      </div>

      {!menu ? (
        <div style={{ textAlign:'center', padding:60, color:'var(--muted)' }}>Cargando menú...</div>
      ) : (
        Object.entries(menu).map(([cat, items]) => (
          <div key={cat} style={{ padding:'16px 16px 4px' }}>
            <div className="section-label">{cat}</div>
            {items.map(item => {
              const qty = carrito[item.id] || 0
              return (
                <div key={item.id} style={{
                  background: qty>0 ? 'rgba(245,166,35,.08)' : 'var(--card)',
                  border: `1.5px solid ${qty>0 ? 'var(--accent)' : 'var(--border)'}`,
                  borderRadius:14, padding:'12px 14px', marginBottom:8,
                  display:'flex', alignItems:'center', justifyContent:'space-between',
                  transition:'all .15s' }}>
                  <div>
                    <div style={{ fontWeight:700, fontSize:15 }}>{item.name}</div>
                    <div style={{ color:'var(--accent)', fontWeight:800, fontSize:13,
                      fontFamily:'var(--mono)', marginTop:2 }}>S/ {item.price.toFixed(2)}</div>
                  </div>
                  <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                    <button onClick={() => setQty(item.id,-1)} style={{
                      width:32, height:32, borderRadius:'50%',
                      background:'var(--surface)', border:'1.5px solid var(--border)',
                      color:'var(--text)', fontSize:20, cursor:'pointer',
                      display:'flex', alignItems:'center', justifyContent:'center', fontWeight:700 }}>−</button>
                    <span style={{ fontFamily:'var(--mono)', fontWeight:700, fontSize:16,
                      color: qty>0 ? 'var(--accent)' : 'var(--muted)',
                      minWidth:20, textAlign:'center' }}>{qty}</span>
                    <button onClick={() => setQty(item.id,1)} style={{
                      width:32, height:32, borderRadius:'50%',
                      background: qty>0 ? 'var(--accent)' : 'var(--surface)',
                      border:'1.5px solid var(--border)',
                      color: qty>0 ? '#111' : 'var(--text)',
                      fontSize:20, cursor:'pointer',
                      display:'flex', alignItems:'center', justifyContent:'center', fontWeight:700 }}>+</button>
                  </div>
                </div>
              )
            })}
          </div>
        ))
      )}

      {/* Adicionales */}
      <div style={{ padding:'12px 16px' }}>
        <div className="section-label">⭐ Adicionales / Notas especiales</div>
        <textarea className="input" value={extras}
          onChange={e => setExtras(e.target.value)}
          placeholder="Ej: Ceviche de S/50, sin cebolla, extra limón..."
          style={{ marginBottom:10 }} />

        <div className="section-label">💰 Precio del adicional</div>
        <div style={{ display:'flex', alignItems:'center', gap:8 }}>
          <div style={{ background:'var(--card)', border:'1.5px solid var(--border)',
            borderRadius:'12px 0 0 12px', padding:'12px 14px',
            color:'var(--accent)', fontWeight:800, fontFamily:'var(--mono)',
            fontSize:15, borderRight:'none' }}>S/</div>
          <input className="input" type="number" min="0" step="0.5"
            value={extrasPrice}
            onChange={e => setExtrasPrice(e.target.value)}
            placeholder="0.00"
            style={{ borderRadius:'0 12px 12px 0', flex:1 }} />
        </div>
        {extrasPrice && parseFloat(extrasPrice) > 0 && (
          <div style={{ fontSize:12, color:'var(--green)', marginTop:6, fontWeight:700 }}>
            ✅ Se sumará S/{parseFloat(extrasPrice).toFixed(2)} al total del pedido
          </div>
        )}
      </div>

      {/* Bottom */}
      <div style={{ position:'fixed', bottom:0, left:0, right:0,
        background:'var(--surface)', borderTop:'1px solid var(--border)',
        padding:'12px 16px 20px' }}>
        {canSend && (
          <div style={{ textAlign:'center', fontSize:12, color:'var(--muted)',
            marginBottom:8, letterSpacing:1 }}>
            {totalItems > 0 && <span style={{ color:'var(--accent)', fontWeight:800 }}>{totalItems} plato(s)</span>}
            <span style={{ color:'var(--accent)', fontFamily:'var(--mono)' }}> · S/ {totalPrice.toFixed(2)}</span>
            {extras && <span> · con adicionales</span>}
          </div>
        )}
        <button className="btn btn-primary"
          style={{ width:'100%', fontSize:16, letterSpacing:2, padding:16 }}
          disabled={!canSend || sending} onClick={enviar}>
          {sending ? 'ENVIANDO...' : '🍳 ENVIAR A COCINA'}
        </button>
      </div>
    </div>
  )
}
