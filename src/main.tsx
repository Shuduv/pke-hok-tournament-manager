import React, { useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowLeft, ArrowRight, Award, Check, CircleHelp, ClipboardList, Download, FileUp, Globe2, LockKeyhole, LogIn, LogOut, Maximize2, Moon, Plus, RotateCcw, Settings, ShieldCheck, Shuffle, Sun, Trash2, Trophy, Users, X, ZoomIn, ZoomOut } from 'lucide-react'
import type { Tournament, Match } from './domain/tournament'
import { addTeam, correctMatchResult, correctThirdPlaceResult, createTournament, drawLuckyLoser, editTeam, generateRound, getTeam, getTournamentPlaces, importArchive, recordThirdPlaceWinner, recordWinner, removeTeam, reopenTeamRegistration, rollbackAndRegenerateRound, setMaxTeamSize, setRankingMode, startTournament } from './domain/tournament'
import { completedRoundCount, mapBracket, playedMatchCount } from './domain/bracket'
import { advancingIds } from './domain/tournament'
import { calculateStandings, correctLeagueBronzeResult, correctLeagueFinalGame, correctRoundRobinResult, getLeaguePlaces, recordLeagueBronzeResult, recordLeagueFinalGame, recordRoundRobinResult, reopenRoundRobin, setLeagueFinalFormat, setRoundRobinBronzeEnabled, setTieBreakOrder, startLeaguePlayoffs, startRoundRobinTournament } from './domain/roundRobin'
import { FortuneWheel } from './components/FortuneWheel'
import { dataAdapter } from './services/adapter'
import type { User } from './services/data'
import './styles.css'

type Toast = { kind: 'ok' | 'error'; text: string }
const LOCAL_UID = 'local-organizer'
const uidOf = (user: User | null) => user?.uid ?? LOCAL_UID

function App() {
  const [user, setUser] = useState<User | null>(null)
  const [items, setItems] = useState<Tournament[]>([])
  const [archives, setArchives] = useState<Tournament[]>(() => { try { return JSON.parse(localStorage.getItem('hok-manager.archives.v1') || '[]').map(importArchive) as Tournament[] } catch { return [] } })
  const [selected, setSelected] = useState<string | null>(null)
  const [toast, setToast] = useState<Toast | null>(null)
  const [loginOpen, setLoginOpen] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [dark, setDark] = useState(() => { const saved = localStorage.getItem('hok-theme'); return saved ? saved === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches })
  const [search, setSearch] = useState('')
  const [connection, setConnection] = useState(navigator.onLine)
  const visibleItems = useMemo(() => [...items.filter(item => !archives.some(archived => archived.id === item.id)), ...archives], [items, archives])
  const current = visibleItems.find(item => item.id === selected) ?? null
  useEffect(() => { document.documentElement.dataset.theme = dark ? 'dark' : 'light'; localStorage.setItem('hok-theme', dark ? 'dark' : 'light') }, [dark])
  useEffect(() => { const online = () => setConnection(true), offline = () => setConnection(false); window.addEventListener('online', online); window.addEventListener('offline', offline); return () => { window.removeEventListener('online', online); window.removeEventListener('offline', offline) } }, [])
  useEffect(() => dataAdapter.subscribe(user?.uid ?? null, setItems, e => notify('error', e.message)), [user])
  useEffect(() => dataAdapter.watchUser?.(setUser), [])
  useEffect(() => { if (selected && !items.some(item => item.id === selected)) setSelected(null) }, [items, selected])
  const notify = (kind: Toast['kind'], text: string) => { setToast({ kind, text }); window.setTimeout(() => setToast(null), 3800) }
  const mutate = async (id: string, action: (t: Tournament) => Tournament) => {
    if (!user) { setLoginOpen(true); return }
    if (!connection && !dataAdapter.local) { notify('error', 'Kapcsolat nélkül a módosítás nem menthető.'); return }
    try { await dataAdapter.transact(id, user.uid, action); notify('ok', 'A módosítás mentve.') }
    catch (e) { notify('error', e instanceof Error ? e.message : 'A mentés nem sikerült.') }
  }
  const deleteTournament = async (id: string): Promise<boolean> => {
    if (!user) { setLoginOpen(true); return false }
    if (!connection && !dataAdapter.local) { notify('error', 'Kapcsolat nélkül a törlés nem menthető.'); return false }
    try { await dataAdapter.remove(id, user.uid); setSelected(null); notify('ok', 'A bajnokság véglegesen törölve.'); return true }
    catch (error) { notify('error', error instanceof Error ? error.message : 'A bajnokság törlése nem sikerült.'); return false }
  }
  return <div className="app-shell">
    <aside className="sidebar">
      <Brand onClick={() => setSelected(null)} />
      <div className="side-label">MENÜ</div>
      <button className={`nav-link ${!selected ? 'active' : ''}`} onClick={() => setSelected(null)}><ClipboardList size={18}/> Bajnokságok</button>
      <button className="nav-link" onClick={() => setImportOpen(true)}><FileUp size={18}/> Archívum importálása</button>
      {user?.isAdmin && !user.local && <button className="nav-link" onClick={() => setSettingsOpen(true)}><Settings size={18}/> Szervezők kezelése</button>}
      <div className="sidebar-spacer" />
      <div className="sidebar-status"><span className={`status-dot ${connection ? 'online' : 'offline'}`} />{dataAdapter.local ? 'Helyi fejlesztői mód' : connection ? 'Online kapcsolat' : 'Kapcsolat megszakadt'}</div>
      <button className="nav-link" onClick={() => setDark(!dark)}>{dark ? <Sun size={18}/> : <Moon size={18}/>} {dark ? 'Világos téma' : 'Sötét téma'}</button>
      <div className="user-card">
         <div className="avatar">{user ? (user.isGlobalOrganizer ? 'H' : user.email?.[0] ?? 'S').toLocaleUpperCase() : 'V'}</div>
         <div className="user-info"><strong>{user ? (user.local ? 'Helyi szervező' : user.isGlobalOrganizer ? 'HÖK szervező' : user.email) : 'Nyilvános nézet'}</strong><span>{user ? 'Szervezői hozzáférés' : 'Csak megtekintés'}</span></div>
        {user ? <button className="icon-button" title="Kijelentkezés" onClick={() => void dataAdapter.signOut?.()}><LogOut size={17}/></button> : <button className="icon-button" title="Szervezői belépés" onClick={() => setLoginOpen(true)}><LogIn size={17}/></button>}
      </div>
    </aside>
    <main className="main-content">
       <header className="topbar"><div className="mobile-brand"><Brand onClick={() => setSelected(null)}/></div><div className="breadcrumb"><span>HÖK</span><span className="crumb-slash">/</span><strong>{current?.name ?? 'Bajnokságok'}</strong></div><div className="top-actions"><span className={`connection-pill ${connection ? '' : 'disconnected'}`}><span className="status-dot"/>{connection ? 'Kapcsolódva' : 'Offline'}</span><button className="icon-button theme-toggle" onClick={() => setDark(!dark)} title={dark ? 'Világos téma' : 'Sötét téma'} aria-label={dark ? 'Világos téma' : 'Sötét téma'}>{dark ? <Sun size={17}/> : <Moon size={17}/>}</button><button className="avatar top-avatar" onClick={() => user ? void dataAdapter.signOut?.() : setLoginOpen(true)} title={user ? 'Kijelentkezés' : 'Belépés'}>{user ? (user.isGlobalOrganizer ? 'H' : user.email?.[0] ?? 'S') : <LogIn size={16}/>}</button></div></header>
       {!current ? <Dashboard items={visibleItems.filter(t => !t.closed && t.name.toLocaleLowerCase('hu').includes(search.toLocaleLowerCase('hu')))} total={visibleItems.filter(t => !t.closed).length} search={search} setSearch={setSearch} user={user} canCreate={!!user && (user.local || user.isAdmin || user.isOrganizer || user.isGlobalOrganizer)} onCreate={() => { if (!user) setLoginOpen(true); else if (user.local || user.isAdmin || user.isOrganizer || user.isGlobalOrganizer) setCreateOpen(true); else notify('error', 'Nincs szervezői jogosultságod.') }} onSelect={setSelected} onImport={() => setImportOpen(true)} /> : <TournamentPage tournament={current} user={archives.some(t => t.id === current.id) ? null : user} mutate={mutate} notify={notify} onAssign={async (uid, enabled) => { try { if (!dataAdapter.assignTournamentOrganizer) throw new Error('A társszervezők kezelése csak Firebase módban érhető el.'); await dataAdapter.assignTournamentOrganizer(current.id, uid, enabled); notify('ok', enabled ? 'A társszervező megkapta a hozzáférést.' : 'A társszervező hozzáférését visszavontad.') } catch (error) { notify('error', error instanceof Error ? error.message : 'A hozzáférés módosítása nem sikerült.') } }} onBack={() => setSelected(null)} onDelete={() => deleteTournament(current.id)} />}
    </main>
    <AnimatePresence>{toast && <motion.div className={`toast ${toast.kind}`} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }}><span>{toast.kind === 'ok' ? <Check size={17}/> : <CircleHelp size={17}/>}</span>{toast.text}</motion.div>}</AnimatePresence>
    {loginOpen && <LoginDialog onClose={() => setLoginOpen(false)} onLogin={async (identifier, password) => { if (!dataAdapter.signIn) throw new Error('A bejelentkezés ebben a módban nem érhető el.'); await dataAdapter.signIn(identifier, password); setLoginOpen(false); notify('ok', dataAdapter.local ? 'Helyi szervezői munkamenet elindult.' : 'Sikeres bejelentkezés.') }} />}
    {createOpen && <CreateDialog onClose={() => setCreateOpen(false)} onCreate={async values => { try { const t = createTournament({ ...values, ownerUid: uidOf(user) }); await dataAdapter.create(t, uidOf(user)); setCreateOpen(false); setSelected(t.id); notify('ok', 'A bajnokság létrejött.') } catch (e) { notify('error', e instanceof Error ? e.message : 'A létrehozás nem sikerült.') } }} />}
    {importOpen && <ImportDialog onClose={() => setImportOpen(false)} onImport={t => { const archive = { ...t, visibility: 'private' as const }; setArchives(old => { const next = [...old.filter(x => x.id !== t.id), archive]; try { localStorage.setItem('hok-manager.archives.v1', JSON.stringify(next)) } catch { notify('error', 'Az archívum megnyílt, de a böngésző tárhelyére nem sikerült menteni.') } return next }); setImportOpen(false); setSelected(t.id); notify('ok', 'Az archívum megnyílt ebben a böngészőben.') }} notify={notify}/>}
    {settingsOpen && <OrganizerDialog onClose={() => setSettingsOpen(false)} onSave={async (uid, enabled) => { try { if (!dataAdapter.setOrganizer) throw new Error('A szervezői kezelés csak Firebase módban érhető el.'); await dataAdapter.setOrganizer(uid, enabled); notify('ok', enabled ? 'A szervező hozzáférést kapott.' : 'A szervező hozzáférését visszavontad.'); setSettingsOpen(false) } catch (error) { notify('error', error instanceof Error ? error.message : 'A módosítás nem sikerült.') } }} />}
  </div>
}

function Brand({ onClick }: { onClick: () => void }) { return <button className="brand" onClick={onClick}><img src="/branding/hok-logo.png" alt="PKE HÖK"/><span><small>TOURNAMENT MANAGER</small></span></button> }

function Dashboard({ items, total, search, setSearch, user, canCreate, onCreate, onSelect, onImport }: { items: Tournament[]; total: number; search: string; setSearch: (v: string) => void; user: User | null; canCreate: boolean; onCreate: () => void; onSelect: (id: string) => void; onImport: () => void }) {
  const active = items.filter(t => t.status === 'active').length
  return <div className="page-wrap">
    <div className="welcome-row"><div><div className="eyebrow"><span className="eyebrow-mark"/> PKE · ORADEA</div><h1>A versenyek <em>otthona.</em></h1><p className="lead">Kövesd a bajnokságokat, intézd a sorsolást és ünnepeld a győzteseket.</p></div><button className="primary-button" onClick={onCreate}>{user && canCreate ? <Plus size={18}/> : <LogIn size={17}/>} {canCreate ? 'Új bajnokság' : user ? 'Szervezői hozzáférés szükséges' : 'Szervezői belépés'}</button></div>
    <section className="stats-grid"><Stat icon={<Trophy/>} label="Bajnokság összesen" value={String(total).padStart(2, '0')} tone="blue"/><Stat icon={<Shuffle/>} label="Folyamatban" value={String(active).padStart(2, '0')} tone="mint"/><Stat icon={<Users/>} label="Szervezői mód" value={user ? 'Aktív' : 'Nyilvános'} tone="gold"/></section>
    <div className="section-heading"><div><h2>Bajnokságok</h2><p>Aktív események és korábbi eredmények</p></div><div className="list-actions"><label className="searchbox"><span>⌕</span><input placeholder="Keresés…" value={search} onChange={e => setSearch(e.target.value)}/></label><button className="secondary-button" onClick={onImport}><FileUp size={16}/> Archívum</button></div></div>
    {items.length === 0 ? <div className="empty-state"><div className="empty-icon"><Trophy size={25}/></div><h3>Még nincs bajnokság</h3><p>Hozz létre egy új versenyt, vagy nyiss meg egy korábban exportált archívumot.</p><div className="empty-actions"><button className="primary-button" onClick={onCreate}><Plus size={17}/> Első bajnokság</button><button className="secondary-button" onClick={onImport}><FileUp size={16}/> Importálás</button></div></div> : <div className="tournament-grid">{items.map(t => <TournamentCard key={t.id} tournament={t} onClick={() => onSelect(t.id)}/>)}</div>}
    <div className="bottom-note"><ShieldCheck size={17}/><span>A nyilvános bajnokságok bárki számára megtekinthetők. Szervezői módosításhoz jelentkezz be.</span><button onClick={() => window.open('/docs/security', '_self')}>Biztonság <ArrowRight size={14}/></button></div>
  </div>
}

function Stat({ icon, label, value, tone }: { icon: React.ReactNode; label: string; value: string; tone: string }) { return <div className="stat-card"><div className={`stat-icon ${tone}`}>{icon}</div><div><span>{label}</span><strong>{value}</strong></div><i/></div> }
function TournamentCard({ tournament: t, onClick }: { tournament: Tournament; onClick: () => void }) {
  const state = t.status === 'active' ? 'Folyamatban' : t.status === 'completed' ? 'Befejeződött' : 'Nevezés nyitva'
  const progressCopy = t.format === 'roundRobin' ? `${t.roundRobin?.matches.filter(match => match.status === 'completed').length ?? 0} / ${t.roundRobin?.matches.length ?? 0} alapszakasz-meccs` : `${completedRoundCount(t)} befejezett forduló`
  const footerCopy = t.format === 'roundRobin' ? (t.roundRobin?.phase === 'setup' ? 'Nevezés' : 'Körmérkőzés') : (t.rounds.length ? `${t.rounds.length} generált forduló` : 'Előkészítés')
  return <button className="tournament-card" onClick={onClick}><div className="card-top"><span className={`state-badge ${t.status}`}>{t.status === 'active' && <span/>}{state}</span><span className="card-scoring">{t.format === 'roundRobin' ? 'Körmérkőzés' : t.scoring === 'winner' ? 'Csak győztes' : 'Pontszámos'}</span></div><h3>{t.name}</h3><div className="card-meta"><span><Users size={15}/>{t.teams.length} csapat</span><span><Check size={15}/>{progressCopy}</span></div><div className="card-progress"><span style={{ width: `${t.teams.length ? Math.min(100, Math.round((t.teams.length / 8) * 100)) : 0}%` }}/></div><div className="card-footer"><span>{footerCopy}</span><span className="card-open">Megnyitás <ArrowRight size={14}/></span></div></button>
}

function TournamentPage({ tournament: t, user, mutate, notify, onAssign, onBack, onDelete }: { tournament: Tournament; user: User | null; mutate: (id: string, action: (t: Tournament) => Tournament) => Promise<void>; notify: (kind: Toast['kind'], text: string) => void; onAssign: (uid: string, enabled: boolean) => Promise<void>; onBack: () => void; onDelete: () => Promise<boolean> }) {
  const [tab, setTab] = useState<'attekintes' | 'csapatok' | 'agrajz'>('attekintes')
  const [teamName, setTeamName] = useState(''), [teamPlayers, setTeamPlayers] = useState<string[]>([])
  const [editingTeamId, setEditingTeamId] = useState<string | null>(null), [editingTeamName, setEditingTeamName] = useState(''), [editingPlayers, setEditingPlayers] = useState<string[]>([])
  const [maxSizeInput, setMaxSizeInput] = useState(String(t.maxTeamSize))
  const [scores, setScores] = useState<Record<string, [string, string]>>({})
  const [byeContinuedRoundId, setByeContinuedRoundId] = useState<string | null>(null)
  const [revealedLuckyLoserRoundId, setRevealedLuckyLoserRoundId] = useState<string | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const matchesRef = useRef<HTMLDivElement>(null)
  const round = t.rounds.at(-1)
  const editable = !!user && !t.closed && (user.local || user.isAdmin || user.isGlobalOrganizer || (user.isOrganizer && t.ownerUids[user.uid] === true))
  const canStart = t.teams.length >= 2 && (t.rankingMode !== 'top3' || t.teams.length >= 3)
  const run = (action: (x: Tournament) => Tournament) => mutate(t.id, action)
  useEffect(() => setMaxSizeInput(String(t.maxTeamSize)), [t.maxTeamSize])
  const register = async (e: React.FormEvent) => { e.preventDefault(); if (!teamName.trim()) return; await run(x => addTeam(x, { name: teamName, players: teamPlayers })); setTeamName(''); setTeamPlayers([]) }
  const saveTeam = (e: React.FormEvent, teamId: string) => { e.preventDefault(); void run(current => editTeam(current, teamId, { name: editingTeamName, players: editingPlayers })); setEditingTeamId(null) }
  const beginEditTeam = (team: Tournament['teams'][number]) => { setEditingTeamId(team.id); setEditingTeamName(team.name); setEditingPlayers([...team.players]) }
  const begin = () => void run(startTournament)
  const addRound = () => void run(generateRound)
  const draw = (r: string) => void mutate(t.id, current => drawLuckyLoser(current, r).tournament)
  const reopen = () => { if (window.confirm('A nevezésre visszalépés törli az összes fordulót, eredményt, erőnyerőt, szerencsés vesztest és a bajnoki címet. Biztosan folytatod?')) void run(current => reopenTeamRegistration(current, t.version)) }
  const correctResult = (roundId: string, match: Match) => {
    const winner = window.prompt(`Ki nyert? Írd be az 1-es vagy 2-es számot:\n1. ${getTeam(t, match.teamAId!).name}\n2. ${getTeam(t, match.teamBId!).name}`)
    if (!winner) return
    const chosen = winner.trim() === '1' ? match.teamAId! : winner.trim() === '2' ? match.teamBId! : null
    if (!chosen) { notify('error', 'Az 1-es vagy 2-es lehetőséget válaszd.'); return }
    let sa: number | null = null, sb: number | null = null
    if (t.scoring === 'score') {
      const a = window.prompt(`${getTeam(t, match.teamAId!).name} új pontszáma`, String(match.scoreA ?? ''))
      const b = window.prompt(`${getTeam(t, match.teamBId!).name} új pontszáma`, String(match.scoreB ?? ''))
      if (a === null || b === null || !a.trim() || !b.trim()) return
      sa = Number(a); sb = Number(b)
    }
    const affectedRound = t.rounds.find(item => item.id === roundId)
    const affected = Boolean(affectedRound?.luckyLoserId) || t.rounds.slice(t.rounds.findIndex(item => item.id === roundId) + 1).length > 0 || t.championId !== null
    if (affected && !window.confirm('Az eredmény javítása törli az érintett fordulót követő fordulókat, a kapcsolódó szerencsés vesztes döntéseket és a bajnoki címet. Biztosan folytatod?')) return
    void run(current => correctMatchResult(current, roundId, match.id, chosen, sa, sb, t.version))
  }
  const regenerate = (roundId: string) => {
    const index = t.rounds.findIndex(item => item.id === roundId)
    const affected = t.rounds.slice(index).some(item => item.matches.some(match => match.status === 'completed' || match.status === 'bye') || item.luckyLoserId) || Boolean(t.championId)
    const warning = affected ? 'Az újrasorsolás törli az érintett forduló és az azt követő fordulók eredményeit. Biztosan folytatod?' : 'Az érintett forduló és az azt követő fordulók új párosításokkal készülnek. Folytatod?'
    if (window.confirm(warning)) void run(current => rollbackAndRegenerateRound(current, roundId, t.version))
  }
  const saveResult = (match: Match, winnerId: string) => {
    const values = scores[match.id] ?? ['', '']; const sa = t.scoring === 'score' ? Number(values[0]) : null; const sb = t.scoring === 'score' ? Number(values[1]) : null
    if (t.scoring === 'score' && (!values[0].trim() || !values[1].trim())) { notify('error', 'Mindkét csapat pontszámát add meg.'); return }
    if (!round) return
    void run(x => recordWinner(x, round.id, match.id, winnerId, sa, sb))
  }
  const saveBronzeResult = (winnerId: string) => {
    const match = t.thirdPlaceMatch, values = match ? scores[match.id] ?? ['', ''] : ['', '']
    if (!match || !match.teamAId || !match.teamBId) return
    const sa = t.scoring === 'score' ? Number(values[0]) : null, sb = t.scoring === 'score' ? Number(values[1]) : null
    if (t.scoring === 'score' && (!values[0].trim() || !values[1].trim())) { notify('error', 'Mindkét csapat pontszámát add meg.'); return }
    void run(current => recordThirdPlaceWinner(current, winnerId, sa, sb))
  }
  const correctBronze = () => {
    const match = t.thirdPlaceMatch
    if (!match?.teamAId || !match.teamBId) return
    const choice = window.prompt(`Ki nyert? Írd be az 1-es vagy 2-es számot:\n1. ${getTeam(t, match.teamAId).name}\n2. ${getTeam(t, match.teamBId).name}`)
    if (!choice) return
    const winner = choice.trim() === '1' ? match.teamAId : choice.trim() === '2' ? match.teamBId : null
    if (!winner) { notify('error', 'Az 1-es vagy 2-es lehetőséget válaszd.'); return }
    let sa: number | null = null, sb: number | null = null
    if (t.scoring === 'score') {
      const a = window.prompt(`${getTeam(t, match.teamAId).name} új pontszáma`, String(match.scoreA ?? ''))
      const b = window.prompt(`${getTeam(t, match.teamBId).name} új pontszáma`, String(match.scoreB ?? ''))
      if (a === null || b === null || !a.trim() || !b.trim()) return
      sa = Number(a); sb = Number(b)
    }
    void run(current => correctThirdPlaceResult(current, winner, sa, sb))
  }
  if (t.format === 'roundRobin' && t.roundRobin) return <RoundRobinPage tournament={t} user={user} editable={editable} mutate={mutate} notify={notify} onBack={onBack} teamName={teamName} setTeamName={setTeamName} teamPlayers={teamPlayers} setTeamPlayers={setTeamPlayers} register={register} />
  return <div className="page-wrap detail-page">
    <button className="back-link" onClick={onBack}><ArrowLeft size={16}/> Vissza a bajnokságokhoz</button>
    <div className="detail-hero"><div><div className="eyebrow"><span className="eyebrow-mark"/>PKE HÖK · BAJNOKSÁG</div><h1>{t.name}</h1><p>A sorsolás és az eredmények áttekintése.</p><div className="hero-tags"><span className={`state-badge ${t.status}`}>{t.status === 'active' ? 'Folyamatban' : t.status === 'completed' ? 'Befejeződött' : 'Nevezés nyitva'}</span><span><Users size={14}/>{t.teams.length} csapat nevezett</span><span>{t.scoring === 'winner' ? 'Csak győztes' : 'Pontszámos'}</span></div></div><div className="hero-trophy"><Trophy size={35}/><small>{round ? `FORDULÓ ${round.number}` : 'A KEZDET'}</small><strong>{t.championId ? getTeam(t, t.championId).name : `${round ? new Set(round.matches.flatMap(m => [m.teamAId, m.teamBId]).filter((id): id is string => Boolean(id)).values()).size : t.teams.length} csapat a fordulóban`}</strong></div></div>
    <div className="tabbar"><button className={tab === 'attekintes' ? 'selected' : ''} onClick={() => setTab('attekintes')}>Áttekintés</button><button className={tab === 'csapatok' ? 'selected' : ''} onClick={() => setTab('csapatok')}>Csapatok <span>{t.teams.length}</span></button><button className={tab === 'agrajz' ? 'selected' : ''} onClick={() => setTab('agrajz')}>Ágrajz</button><div className="tabbar-end"><button className="secondary-button small" onClick={() => exportJson(t)}><Download size={15}/> JSON</button></div></div>
    {tab === 'attekintes' && <div className="content-grid"><section className="content-main">
      {t.status === 'registration' && <div className="surface-card registration"><div className="surface-heading"><div className="section-icon"><Users size={18}/></div><div><h2>Csapatnevezés</h2><p>{t.teams.length} / 64 csapat • csapatonként legfeljebb {t.maxTeamSize} játékos</p></div></div>{editable && <form className="team-form" onSubmit={register}><input required minLength={2} maxLength={60} placeholder="Csapat neve" value={teamName} onChange={e => setTeamName(e.target.value)}/><TeamMemberFields players={teamPlayers} setPlayers={setTeamPlayers} max={t.maxTeamSize}/><button className="primary-button" type="submit"><Plus size={16}/> Nevezés</button></form>}{editable && <div className="action-row"><button className="primary-button" disabled={!canStart} onClick={begin}><Shuffle size={16}/> Bajnokság indítása és sorsolás</button><span className="helper-copy">{t.rankingMode === 'top3' && t.teams.length < 3 ? 'TOP 3 módhoz legalább 3 csapat szükséges.' : 'A nyitóforduló párosításai véletlenszerűen készülnek.'}</span></div>}{!editable && <div className="info-panel">A nevezés jelenleg nem módosítható.</div>}</div>}
      {t.status === 'active' && round && <>
        {round.status === 'lucky-loser-pending' || round.luckyLoserId ? <LuckyLoserCard round={round} tournament={t} onDraw={() => draw(round.id)} enabled={editable} onReveal={() => setRevealedLuckyLoserRoundId(round.id)} onSpinStart={() => setRevealedLuckyLoserRoundId(null)} onContinue={addRound}/> : null}
        {round.byeEligible.length > 0 && <ByeWheelCard round={round} tournament={t} onReveal={() => {}} onSpinStart={() => setByeContinuedRoundId(null)} onContinue={() => { setByeContinuedRoundId(round.id); matchesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }}/>}
        <div className="surface-card" ref={matchesRef}><div className="surface-heading"><div className="section-icon blue"><Shuffle size={18}/></div><div><h2>{round.number}. forduló</h2><p>{round.matches.filter(m => m.status !== 'pending').length} / {round.matches.length} mérkőzés rögzítve</p></div><span className="live-badge"><i/> ÉLŐ</span></div>{round.byeEligible.length > 0 && byeContinuedRoundId !== round.id ? <div className="quiet-empty">Az erőnyerő kijelölve. Pörgesd újra vagy válaszd a Folytatás gombot a mérkőzések megnyitásához.</div> : <div className="match-list">{round.matches.map(m => <MatchCard key={m.id} match={m} t={t} scores={scores} setScores={setScores} editable={editable && m.status === 'pending'} onSave={winner => saveResult(m, winner)}/>)}</div>}{editable && <div className="action-row"><button className="secondary-button" onClick={reopen}>Visszalépés</button><button className="secondary-button" onClick={() => regenerate(round.id)}>Forduló újrasorsolása</button></div>}</div>
        {round.status === 'ready' && !round.luckyLoserId && <div className="advance-banner"><div><Check size={18}/><span><b>A forduló lezárult.</b> Az eredmények rögzítve, készen áll a következő sorsolás.</span></div><button className="primary-button" onClick={addRound}><Shuffle size={16}/> {advancingIds(t).length % 2 ? 'Sorsolás indítása' : 'Következő forduló'}</button></div>}
      </>}
      {t.rankingMode === 'top3' && t.thirdPlaceMatch && <ThirdPlaceCard tournament={t} match={t.thirdPlaceMatch} scores={scores} setScores={setScores} editable={editable} onSave={saveBronzeResult} onCorrect={correctBronze}/>}
      {t.status === 'completed' && <TournamentResults tournament={t}/>}
      <div className="surface-card history"><div className="surface-heading"><div className="section-icon mint"><ClipboardList size={18}/></div><div><h2>Fordulók története</h2><p>A bajnokság összes eddigi eseménye</p></div></div>{t.rounds.length ? <RoundHistory tournament={t} editable={editable} onCorrect={correctResult} onRegenerate={regenerate} concealLuckyLoserRoundId={round?.luckyLoserId && revealedLuckyLoserRoundId !== round.id ? round.id : null}/> : <div className="quiet-empty">A fordulók a bajnokság indítása után jelennek meg.</div>}</div>
    </section><aside className="content-aside"><div className="surface-card side-summary"><h3>Bajnokság adatai</h3><InfoRow icon={<Users/>} label="Nevezett csapat" value={`${t.teams.length} / 64`}/><InfoRow icon={<Users/>} label="Maximum csapatonként" value={`${t.maxTeamSize} fő`}/><InfoRow icon={<Award/>} label="Helyezések" value={t.rankingMode === 'top3' ? 'Dobogó · TOP 3' : 'Csak győztes · TOP 1'}/>{editable && <fieldset className="ranking-setting"><legend>Helyezések módosítása</legend><div className="ranking-options"><button type="button" className={t.rankingMode === 'top1' ? 'selected' : ''} onClick={() => void run(current => setRankingMode(current, 'top1'))}>Csak győztes (TOP 1)</button><button type="button" className={t.rankingMode === 'top3' ? 'selected' : ''} disabled={t.teams.length < 3} onClick={() => void run(current => setRankingMode(current, 'top3'))}>Dobogós helyezések (TOP 3)</button></div><small>{t.teams.length < 3 ? 'A TOP 3 módhoz legalább 3 nevezett csapat szükséges.' : 'Bronzmérkőzés csak két valódi elődöntő-vesztessel rendezhető.'}</small></fieldset>}{editable && <form className="max-size-form" onSubmit={event => { event.preventDefault(); const value = Number(maxSizeInput); void run(current => setMaxTeamSize(current, value)) }}><label>Csapatlétszám módosítása<input type="number" min="1" step="1" required value={maxSizeInput} onChange={event => setMaxSizeInput(event.target.value)}/></label><button className="secondary-button full" type="submit">Maximum mentése</button><small>A már rögzített tagok száma alá nem csökkenthető.</small></form>}<InfoRow icon={<Shuffle/>} label="Generált forduló" value={String(t.rounds.length)}/><InfoRow icon={<Check/>} label="Befejezett forduló" value={String(completedRoundCount(t))}/><InfoRow icon={<Award/>} label="Lejátszott mérkőzés" value={String(playedMatchCount(t))}/><InfoRow icon={<Award/>} label="Pontozás" value={t.scoring === 'winner' ? 'Csak győztes' : 'Pontszámos'}/><InfoRow icon={t.visibility === 'public' ? <Globe2/> : <LockKeyhole/>} label="Láthatóság" value={t.visibility === 'public' ? 'Nyilvános' : 'Privát'}/><div className="format-explainer"><b>Újrasorsolt formátum</b><p>Minden forduló előtt új, véletlenszerű párosítás készül. A sorsolás a mentett eredményekből indul.</p></div></div>{user?.isAdmin && !user.local && <TournamentAccess tournament={t} onAssign={onAssign}/>}<div className="surface-card quick-export"><div className="mini-trophy"><Award size={21}/></div><h3>Vidd magaddal az eredményt</h3><p>A teljes bajnoki történetet több formátumban is mentheted.</p><button className="secondary-button full" onClick={() => exportJson(t)}><Download size={16}/> JSON exportálása</button><button className="secondary-button full csv-export" onClick={() => exportCsv(t)}><Download size={16}/> CSV exportálása</button><button className="text-button" onClick={() => window.print()}>Nyomtatható nézet / PDF <ArrowRight size={14}/></button></div>{editable && <div className="surface-card danger-zone"><h3>Veszélyzóna</h3><p>A bajnokság végleges törlése eltávolítja az összes csapatot, mérkőzést, eredményt és sorsolási előzményt.</p><button className="danger-button" onClick={() => setDeleteOpen(true)}><Trash2 size={15}/> Bajnokság törlése</button></div>}</aside></div>}
    {tab === 'csapatok' && <div className="surface-card team-directory"><div className="surface-heading"><div className="section-icon"><Users size={18}/></div><div><h2>Nevezett csapatok</h2><p>A verseny minden résztvevője • legfeljebb {t.maxTeamSize} játékos / csapat</p></div><span className="count-chip">{t.teams.length}</span></div>{editable && t.status !== 'registration' && <div className="action-row"><button className="primary-button" onClick={reopen}>Csapatok szerkesztése</button><span className="helper-copy">A név- és játékosmódosítás megőrzi a sorsolást. A létszám módosításához vissza kell lépni a nevezéshez.</span></div>}{editable && t.status === 'registration' && <form className="team-form" onSubmit={register}><input required minLength={2} maxLength={60} placeholder="Csapat neve" value={teamName} onChange={e => setTeamName(e.target.value)}/><TeamMemberFields players={teamPlayers} setPlayers={setTeamPlayers} max={t.maxTeamSize}/><button className="primary-button" type="submit"><Plus size={16}/> Nevezés</button></form>}{editable && t.status === 'registration' && <div className="action-row"><button className="secondary-button" onClick={begin} disabled={!canStart}>Vissza a bajnokságba · indítás</button></div>}{t.teams.length ? <div className="directory-list">{t.teams.map((team, index) => <React.Fragment key={team.id}><div className="directory-row"><span className="rank-number">{String(index + 1).padStart(2, '0')}</span><div className="directory-avatar">{team.name.slice(0, 1).toLocaleUpperCase('hu')}</div><div className="directory-name"><b>{team.name}</b><span>{team.players.filter(Boolean).join(' · ') || 'Játékosnév nincs megadva'}</span></div><div className="directory-tags">{team.byeCount > 0 && <span className="tag bye-tag">{team.byeCount} × erőnyerő</span>}{team.luckyLoser && <span className="tag lucky-tag">Szerencsés vesztes</span>}</div>{editable && <div className="directory-actions"><button className="secondary-button small" onClick={() => beginEditTeam(team)}>Tagok és név szerkesztése</button>{t.status === 'registration' && <button className="danger-button small" disabled={t.teams.length <= 2} onClick={() => { if (window.confirm(`Eltávolítod a(z) ${team.name} csapatot?`)) void run(current => removeTeam(current, team.id)) }}>Eltávolítás</button>}</div>}</div>{editingTeamId === team.id && editable && <form className="team-edit-form" onSubmit={event => saveTeam(event, team.id)}><label>Csapat neve<input required minLength={2} maxLength={60} value={editingTeamName} onChange={event => setEditingTeamName(event.target.value)}/></label><TeamMemberFields players={editingPlayers} setPlayers={setEditingPlayers} max={t.maxTeamSize}/><div className="action-row"><button className="primary-button" type="submit">Tagok mentése</button><button className="secondary-button" type="button" onClick={() => setEditingTeamId(null)}>Mégse</button></div></form>}</React.Fragment>)}</div> : <div className="quiet-empty">Még nem nevezett csapat.</div>}</div>}
    {tab === 'agrajz' && <Bracket tournament={t}/>}
    {deleteOpen && <DeleteTournamentDialog tournament={t} onClose={() => setDeleteOpen(false)} onBackup={() => exportJson(t)} onDelete={onDelete}/>}
  </div>
}

function InfoRow({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) { return <div className="info-row"><span>{icon}</span><div><small>{label}</small><b>{value}</b></div></div> }
function RoundRobinPage({ tournament: t, user, editable, mutate, notify, onBack, teamName, setTeamName, teamPlayers, setTeamPlayers, register }: { tournament: Tournament; user: User | null; editable: boolean; mutate: (id: string, action: (t: Tournament) => Tournament) => Promise<void>; notify: (kind: Toast['kind'], text: string) => void; onBack: () => void; teamName: string; setTeamName: (v: string) => void; teamPlayers: string[]; setTeamPlayers: React.Dispatch<React.SetStateAction<string[]>>; register: (e: React.FormEvent) => Promise<void> }) {
  const league = t.roundRobin!
  const [tab, setTab] = useState<'matches' | 'table' | 'playoffs'>('matches')
  const [scores, setScores] = useState<Record<string, [string, string]>>({})
  const standings = useMemo(() => calculateStandings(t), [t])
  const team = (id: string) => t.teams.find(item => item.id === id)?.name ?? 'Ismeretlen csapat'
  const run = (action: (current: Tournament) => Tournament) => void mutate(t.id, action)
  const collectScore = (key: string, winnerId: string, action: (current: Tournament, score: { winnerId: string; scoreA: number | null; scoreB: number | null }) => Tournament) => {
    const values = scores[key] ?? ['', '']
    if (t.scoring === 'score' && (!values[0].trim() || !values[1].trim())) { notify('error', 'Mindkét csapat pontszámát add meg.'); return }
    run(current => action(current, { winnerId, scoreA: t.scoring === 'score' ? Number(values[0]) : null, scoreB: t.scoring === 'score' ? Number(values[1]) : null }))
  }
  const correctedScore = (key: string, a: string, b: string, winnerId: string, action: (current: Tournament, score: { winnerId: string; scoreA: number | null; scoreB: number | null }) => Tournament) => {
    let scoreA: number | null = null, scoreB: number | null = null
    if (t.scoring === 'score') {
      const sa = window.prompt(`${team(a)} új pontszáma`, String(scores[key]?.[0] ?? ''))
      const sb = window.prompt(`${team(b)} új pontszáma`, String(scores[key]?.[1] ?? ''))
      if (sa === null || sb === null || !sa.trim() || !sb.trim()) return
      scoreA = Number(sa); scoreB = Number(sb)
    }
    run(current => action(current, { winnerId, scoreA, scoreB }))
  }
  const startPlayoffs = () => run(startLeaguePlayoffs)
  const reopen = () => {
    const dependent = league.phase === 'playoffs' || league.phase === 'completed'
    if (dependent && !window.confirm('Az alapszakasz újranyitása archiválja a jelenlegi döntőt és bronzmérkőzést, az eredményeikkel együtt. Folytatod?')) return
    run(current => reopenRoundRobin(current, user?.uid ?? 'local-organizer', dependent))
  }
  const places = getLeaguePlaces(t)
  const finished = league.phase === 'completed'
  return <div className="page-wrap detail-page">
    <button className="back-link" onClick={onBack}><ArrowLeft size={16}/> Vissza a bajnokságokhoz</button>
    <div className="detail-hero"><div><div className="eyebrow"><span className="eyebrow-mark"/>PKE HÖK · KÖRMÉRKŐZÉS</div><h1>{t.name}</h1><p>Minden csapat egyszer játszik minden ellenféllel; a tabella az eredményekből frissül.</p><div className="hero-tags"><span className={`state-badge ${t.status}`}>{finished ? 'Befejeződött' : league.phase === 'setup' ? 'Nevezés nyitva' : 'Folyamatban'}</span><span><Users size={14}/>{t.teams.length} csapat</span><span>{t.scoring === 'winner' ? 'BO1 · győzelem = 1 pont' : 'Pontszámos · győzelem = 1 pont'}</span></div></div><div className="hero-trophy"><Trophy size={35}/><small>{league.phase === 'setup' ? 'KÖRMÉRKŐZÉS' : `${league.matches.filter(m => m.status === 'completed').length} / ${league.matches.length} MÉRKŐZÉS`}</small><strong>{t.championId ? team(t.championId) : 'Bajnokság'}</strong></div></div>
    <div className="tabbar"><button className={tab === 'matches' ? 'selected' : ''} onClick={() => setTab('matches')}>Mérkőzések <span>{league.matches.length}</span></button><button className={tab === 'table' ? 'selected' : ''} onClick={() => setTab('table')}>Tabella</button><button className={tab === 'playoffs' ? 'selected' : ''} onClick={() => setTab('playoffs')}>Helyosztók</button></div>
    {league.phase === 'setup' && <section className="surface-card registration"><div className="surface-heading"><div className="section-icon"><Users size={18}/></div><div><h2>Csapatnevezés</h2><p>{t.teams.length} / 64 csapat • legfeljebb {t.maxTeamSize} játékos csapatonként</p></div></div>{editable ? <><form className="team-form" onSubmit={register}><input required minLength={2} maxLength={60} placeholder="Csapat neve" value={teamName} onChange={e => setTeamName(e.target.value)}/><TeamMemberFields players={teamPlayers} setPlayers={setTeamPlayers} max={t.maxTeamSize}/><button className="primary-button" type="submit"><Plus size={16}/> Nevezés</button></form><label className="league-toggle"><input type="checkbox" checked={league.bronzeEnabled} onChange={e => run(current => setRoundRobinBronzeEnabled(current, e.target.checked))}/> Bronzmérkőzés 4 vagy több csapat esetén</label><div className="action-row"><button className="primary-button" disabled={t.teams.length < 2} onClick={() => run(startRoundRobinTournament)}><Shuffle size={16}/> Körmérkőzés indítása</button><span className="helper-copy">Legalább két csapat szükséges. A forduló sorrendje igyekszik elkerülni az egymást követő szereplést.</span></div></> : <div className="info-panel">A nevezés módosításához jelentkezz be szervezőként.</div>}</section>}
    {tab === 'matches' && <section className="surface-card"><div className="surface-heading"><div className="section-icon"><Shuffle size={18}/></div><div><h2>Alapszakasz mérkőzései</h2><p>A következő nyitott találkozó kiemelve.</p></div></div>{league.matches.length === 0 ? <p className="helper-copy">A párosítások az indításkor készülnek el.</p> : league.matches.map((match, index) => <div className={`league-match ${match.status === 'pending' && !league.matches.slice(0,index).some(m => m.status === 'pending') ? 'next' : ''}`} key={match.id}><div className="league-match-number">{match.sequence}</div><div className="league-match-teams"><strong>{team(match.teamAId)}</strong><span>vs.</span><strong>{team(match.teamBId)}</strong></div>{match.status === 'completed' ? <div className="league-result">{team(match.winnerId!)} nyert {t.scoring === 'score' ? `· ${match.scoreA}–${match.scoreB}` : ''}{editable && <button className="text-button" onClick={() => { const choice = window.prompt(`Új győztes?\n1. ${team(match.teamAId)}\n2. ${team(match.teamBId)}`); if (choice !== '1' && choice !== '2') return; const winnerId = choice === '1' ? match.teamAId : match.teamBId; const hasPlayoffs = league.phase === 'playoffs' || league.phase === 'completed'; if (hasPlayoffs && !window.confirm('A javítás archiválja a jelenlegi helyosztókat az eredményeikkel együtt. Folytatod?')) return; correctedScore(match.id, match.teamAId, match.teamBId, winnerId, (current, score) => correctRoundRobinResult(current, match.id, score, user?.uid ?? 'local-organizer', hasPlayoffs)) }}><RotateCcw size={14}/> Javítás</button>}</div> : <LeagueResultEntry matchId={match.id} a={team(match.teamAId)} b={team(match.teamBId)} scoring={t.scoring} scores={scores} setScores={setScores} editable={editable} onChoose={side => collectScore(match.id, side === 'a' ? match.teamAId : match.teamBId, (current, score) => recordRoundRobinResult(current, match.id, score))}/>}</div>)}</section>}
    {tab === 'table' && <section className="surface-card"><div className="surface-heading"><div className="section-icon"><Trophy size={18}/></div><div><h2>Tabella</h2><p>Győzelem: 1 pont · vereség: 0 pont · holtversenynél minitabella dönt.</p></div></div><div className="league-table-wrap"><table className="league-table"><thead><tr><th>Hely</th><th>Csapat</th><th>M</th><th>Gy</th><th>V</th><th>Pont</th></tr></thead><tbody>{standings.rows.map(row => <tr key={row.teamId} className={`${row.rank <= 2 && league.phase !== 'setup' ? 'qualifier' : ''} ${row.tied ? 'tied' : ''}`}><td>{row.rank}{row.tied ? '=' : '.'}</td><td>{team(row.teamId)}{row.tied && <small>Holtverseny</small>}</td><td>{row.played}</td><td>{row.wins}</td><td>{row.losses}</td><td><b>{row.points}</b></td></tr>)}</tbody></table></div>{standings.unresolvedTies.map(group => <TieBreakEditor key={group.join(':')} teamIds={group} teamName={team} editable={editable} onSave={ordered => run(current => setTieBreakOrder(current, group, ordered, user?.uid ?? 'local-organizer'))}/>)}{editable && league.phase === 'roundRobin' && <div className="action-row"><button className="primary-button" disabled={league.matches.length === 0 || league.matches.some(match => match.status !== 'completed') || standings.unresolvedTies.length > 0} onClick={startPlayoffs}><Trophy size={16}/> Helyosztók létrehozása</button><span className="helper-copy">Minden mérkőzés és holtverseny lezárása szükséges.</span></div>}</section>}
    {tab === 'playoffs' && <section className="surface-card"><div className="surface-heading"><div className="section-icon"><Award size={18}/></div><div><h2>Helyosztók</h2><p>A döntő BO1-ről BO3-ra vagy BO5-re állítható a kezdés előtt.</p></div></div>{league.phase === 'roundRobin' && <p className="info-panel">A helyosztók az összes alapszakasz-mérkőzés és holtverseny lezárása után indíthatók a Tabella nézetben.</p>}{league.final && <><div className="league-playoff-card"><h3>Döntő · {team(league.final.teamAId)} – {team(league.final.teamBId)}</h3><label className="final-format">Döntő formátuma <select disabled={!editable || league.final.games.length > 0 || league.final.status === 'completed'} value={league.final.bestOf} onChange={e => run(current => setLeagueFinalFormat(current, Number(e.target.value) as 1 | 3 | 5, user?.uid ?? 'local-organizer'))}><option value="1">BO1 · egy győzelem</option><option value="3">BO3 · két győzelem</option><option value="5">BO5 · három győzelem</option></select></label><p>Állás: {league.final.games.filter(game => game.winnerId === league.final!.teamAId).length} – {league.final.games.filter(game => game.winnerId === league.final!.teamBId).length} · {league.final.status === 'completed' ? `Győztes: ${team(league.final.winnerId!)}` : 'Folyamatban'}</p>{league.final.games.map((game, index) => <div className="league-game" key={`${league.final!.id}-${index}`}>Menet {index + 1}: <b>{team(game.winnerId)}</b>{t.scoring === 'score' ? ` · ${game.scoreA}–${game.scoreB}` : ''}{editable && <button className="text-button" onClick={() => { const choice = window.prompt(`Menet javítása\n1. ${team(league.final!.teamAId)}\n2. ${team(league.final!.teamBId)}`); if (choice !== '1' && choice !== '2') return; if (!window.confirm('A javítás visszavonja az utána következő meneteket. Folytatod?')) return; correctedScore(String(index), league.final!.teamAId, league.final!.teamBId, choice === '1' ? league.final!.teamAId : league.final!.teamBId, (current, score) => correctLeagueFinalGame(current, index, score, user?.uid ?? 'local-organizer', true)) }}><RotateCcw size={14}/> Javítás</button>}</div>)}{league.final.status === 'pending' && <LeagueResultEntry matchId="final" a={team(league.final.teamAId)} b={team(league.final.teamBId)} scoring={t.scoring} scores={scores} setScores={setScores} editable={editable} onChoose={side => collectScore('final', side === 'a' ? league.final!.teamAId : league.final!.teamBId, (current, score) => recordLeagueFinalGame(current, score))}/>}{league.final.games.length > 0 && league.final.status === 'pending' && editable && <button className="secondary-button small" onClick={() => { if (window.confirm('A döntő formátumváltása archiválja és alaphelyzetbe állítja az eddigi meneteket. Folytatod?')) run(current => setLeagueFinalFormat(current, league.final!.bestOf === 1 ? 3 : league.final!.bestOf === 3 ? 5 : 1, user?.uid ?? 'local-organizer', true)) }}>Döntő formátumának módosítása…</button>}</div></>}
      {league.bronzeMatch && <div className="league-playoff-card"><h3>Bronzmérkőzés · {team(league.bronzeMatch.teamAId)} – {team(league.bronzeMatch.teamBId)}</h3>{league.bronzeMatch.status === 'completed' ? <p>Győztes: <b>{team(league.bronzeMatch.winnerId!)}</b> · {league.bronzeMatch.scoreA ?? 'BO1'}–{league.bronzeMatch.scoreB ?? ''}{editable && <button className="text-button" onClick={() => { const choice = window.prompt(`Új győztes?\n1. ${team(league.bronzeMatch!.teamAId)}\n2. ${team(league.bronzeMatch!.teamBId)}`); if (choice !== '1' && choice !== '2') return; if (finished && !window.confirm('A bronzeredmény javítása módosítja a lezárt helyezéseket. Folytatod?')) return; correctedScore('bronze', league.bronzeMatch!.teamAId, league.bronzeMatch!.teamBId, choice === '1' ? league.bronzeMatch!.teamAId : league.bronzeMatch!.teamBId, (current, score) => correctLeagueBronzeResult(current, score, true)) }}><RotateCcw size={14}/> Javítás</button>}</p> : <LeagueResultEntry matchId="bronze" a={team(league.bronzeMatch.teamAId)} b={team(league.bronzeMatch.teamBId)} scoring={t.scoring} scores={scores} setScores={setScores} editable={editable} onChoose={side => collectScore('bronze', side === 'a' ? league.bronzeMatch!.teamAId : league.bronzeMatch!.teamBId, (current, score) => recordLeagueBronzeResult(current, score))}/>}</div>}
      {finished && <div className="league-podium"><h3>Végleges helyezések</h3>{[[1, places.first], [2, places.second], [3, places.third], [4, places.fourth]].filter((place): place is [number, string] => Boolean(place[1])).map(([rank, teamId]) => <div key={rank}><b>{rank}.</b> {team(teamId)}</div>)}</div>}{editable && (league.phase === 'playoffs' || league.phase === 'completed') && <button className="secondary-button" onClick={reopen}><RotateCcw size={16}/> Alapszakasz újranyitása</button>}</section>}
    <section className="surface-card league-team-list"><div className="surface-heading"><div className="section-icon"><Users size={18}/></div><div><h2>Nevezett csapatok</h2><p>{t.teams.length} csapat</p></div></div><div className="team-chip-list">{t.teams.map(item => <span className="team-chip" key={item.id}>{item.name}</span>)}</div></section>
  </div>
}

function LeagueResultEntry({ matchId, a, b, scoring, scores, setScores, editable, onChoose }: { matchId: string; a: string; b: string; scoring: Tournament['scoring']; scores: Record<string, [string, string]>; setScores: React.Dispatch<React.SetStateAction<Record<string, [string, string]>>>; editable: boolean; onChoose: (winnerId: string) => void }) {
  if (!editable) return <span className="helper-copy">Eredményre vár</span>
  const values = scores[matchId] ?? ['', '']
  const updateScore = (index: 0 | 1, value: string) => setScores(current => ({ ...current, [matchId]: index === 0 ? [value, current[matchId]?.[1] ?? ''] : [current[matchId]?.[0] ?? '', value] }))
  return <div className="league-result-entry">{scoring === 'score' && <div className="league-score-inputs"><label>{a}<input aria-label={`${a} pontszáma`} type="number" min="0" value={values[0]} onChange={e => updateScore(0, e.target.value)}/></label><label>{b}<input aria-label={`${b} pontszáma`} type="number" min="0" value={values[1]} onChange={e => updateScore(1, e.target.value)}/></label></div>}<div><button className="secondary-button small" onClick={() => onChoose('a')}>{a} nyert</button><button className="secondary-button small" onClick={() => onChoose('b')}>{b} nyert</button></div></div>
}

function TieBreakEditor({ teamIds, teamName, editable, onSave }: { teamIds: string[]; teamName: (id: string) => string; editable: boolean; onSave: (ids: string[]) => void }) {
  const [ordered, setOrdered] = useState(teamIds)
  return <div className="tie-break-editor"><b>Feloldatlan holtverseny · minitabella alapján is azonos</b><p>A szervező által megadott sorrendet a rendszer naplózza.</p>{ordered.map((id, index) => <div key={id}><span>{index + 1}. {teamName(id)}</span><button className="secondary-button small" disabled={!editable || index === 0} onClick={() => setOrdered(current => { const next = [...current]; [next[index - 1], next[index]] = [next[index]!, next[index - 1]!]; return next })}>↑</button><button className="secondary-button small" disabled={!editable || index === ordered.length - 1} onClick={() => setOrdered(current => { const next = [...current]; [next[index], next[index + 1]] = [next[index + 1]!, next[index]!]; return next })}>↓</button></div>)}{editable && <button className="primary-button small" onClick={() => onSave(ordered)}>Sorrend mentése</button>}</div>
}

function TeamMemberFields({ players, setPlayers, max }: { players: string[]; setPlayers: React.Dispatch<React.SetStateAction<string[]>>; max: number }) {
  return <div className="member-fields"><div className="member-fields-heading"><b>Játékosok <small>nem kötelező · legfeljebb {max} fő</small></b>{players.length < max && <button className="text-button" type="button" onClick={() => setPlayers(current => [...current, ''])}><Plus size={14}/> Tag hozzáadása</button>}</div>{players.map((player, index) => <div className="member-input-row" key={index}><input aria-label={`${index + 1}. játékos neve`} maxLength={60} placeholder={`${index + 1}. játékos neve`} value={player} onChange={event => setPlayers(current => current.map((value, currentIndex) => currentIndex === index ? event.target.value : value))}/><button className="icon-button" type="button" title="Tag eltávolítása" aria-label="Tag eltávolítása" onClick={() => setPlayers(current => current.filter((_, currentIndex) => currentIndex !== index))}><X size={15}/></button></div>)}</div>
}
function TournamentAccess({ tournament, onAssign }: { tournament: Tournament; onAssign: (uid: string, enabled: boolean) => Promise<void> }) { const [uid, setUid] = useState(''), [enabled, setEnabled] = useState(true); const owners = Object.entries(tournament.ownerUids).filter(([, isOwner]) => isOwner); return <div className="surface-card access-card"><h3><ShieldCheck size={15}/> Szervezői hozzáférés</h3><p>Az itt megadott, már engedélyezett UID-k valós időben együtt kezelhetik a bajnokságot.</p><div className="owner-list">{owners.map(([owner]) => <span key={owner}>{owner}</span>)}</div><form className="access-form" onSubmit={e => { e.preventDefault(); void onAssign(uid.trim(), enabled); setUid('') }}><input required minLength={5} value={uid} onChange={e => setUid(e.target.value)} placeholder="Szervező Firebase UID"/><select value={enabled ? 'add' : 'remove'} onChange={e => setEnabled(e.target.value === 'add')}><option value="add">Hozzáadás</option><option value="remove">Eltávolítás</option></select><button className="secondary-button full" type="submit">Mentés</button></form><small>Az UID-nak előbb szerepelnie kell a globális szervezők között.</small></div> }

function MatchCard({ match: m, t, scores, setScores, editable, onSave }: { match: Match; t: Tournament; scores: Record<string, [string, string]>; setScores: React.Dispatch<React.SetStateAction<Record<string, [string, string]>>>; editable: boolean; onSave: (winnerId: string) => void }) {
  const a = m.teamAId ? getTeam(t, m.teamAId) : null, b = m.teamBId ? getTeam(t, m.teamBId) : null
  if (m.status === 'bye') return <div className="match-card bye-match"><div className="bye-team"><div className="team-mark">{a?.name.slice(0, 1)}</div><b>{a?.name}</b><span className="tag bye-tag">Erőnyerő · továbbjutott</span></div><ArrowRight className="match-arrow" size={17}/><span className="advance-text">Következő forduló</span></div>
  if (!a || !b) return null
  const vals = scores[m.id] ?? ['', '']
  return <div className={`match-card ${m.status === 'completed' ? 'done-match' : ''}`}><div className="match-teams"><div className={`match-team ${m.winnerId === a.id ? 'winner' : ''}`}><div className="team-mark">{a.name.slice(0, 1)}</div><span><b>{a.name}</b>{m.winnerId === a.id && <small>Győztes</small>}</span>{t.scoring === 'score' && <strong>{m.status === 'completed' ? m.scoreA : ''}</strong>}</div><div className="versus">VS</div><div className={`match-team ${m.winnerId === b.id ? 'winner' : ''}`}><div className="team-mark">{b.name.slice(0, 1)}</div><span><b>{b.name}</b>{m.winnerId === b.id && <small>Győztes</small>}</span>{t.scoring === 'score' && <strong>{m.status === 'completed' ? m.scoreB : ''}</strong>}</div></div>{m.status === 'completed' ? <div className="match-result"><Check size={14}/> Rögzítve</div> : editable && <div className="match-controls">{t.scoring === 'score' && <div className="score-fields"><input aria-label={`${a.name} pontszáma`} type="number" min="0" step="1" placeholder="Pont" value={vals[0]} onChange={e => setScores(prev => ({ ...prev, [m.id]: [e.target.value, vals[1]] }))}/><span>–</span><input aria-label={`${b.name} pontszáma`} type="number" min="0" step="1" placeholder="Pont" value={vals[1]} onChange={e => setScores(prev => ({ ...prev, [m.id]: [vals[0], e.target.value] }))}/></div>}<button className="winner-button" onClick={() => onSave(a.id)}> <Check size={14}/> {a.name} győzött</button><button className="winner-button" onClick={() => onSave(b.id)}><Check size={14}/> {b.name} győzött</button></div>}</div>
}

function LuckyLoserCard({ round, tournament, onDraw, enabled, onReveal, onSpinStart, onContinue }: { round: NonNullable<Tournament['rounds'][number]>; tournament: Tournament; onDraw: () => void; enabled: boolean; onReveal: () => void; onSpinStart: () => void; onContinue: () => void }) {
  const candidates = round.luckyLoserEligible.map(id => getTeam(tournament, id))
  return <FortuneWheel title="Szerencsés vesztes" description="A továbbjutók száma páratlan. A kisorsolt csapat visszatér a versenybe." candidates={candidates} selectedId={round.luckyLoserId} selectedLabel="SZERENCSÉS VESZTES" onDraw={onDraw} drawEnabled={enabled} continueLabel="Folytatás" onContinue={onContinue} onResultReveal={onReveal} onSpinStart={onSpinStart}/>
}

function ByeWheelCard({ round, tournament, onReveal, onSpinStart, onContinue }: { round: NonNullable<Tournament['rounds'][number]>; tournament: Tournament; onReveal: () => void; onSpinStart: () => void; onContinue: () => void }) {
  const selectedId = round.matches.find(match => match.status === 'bye')?.teamAId ?? null
  const candidates = round.byeEligible.map(id => getTeam(tournament, id))
  return <FortuneWheel title="Erőnyerő sorsolás" description="A legkevesebb korábbi erőnyerővel rendelkező aktív csapatok kerültek a kerékre." candidates={candidates} selectedId={selectedId} selectedLabel="ERŐNYERŐ" continueLabel="Folytatás" onContinue={onContinue} onResultReveal={onReveal} onSpinStart={onSpinStart}/>
}

function RoundHistory({ tournament: t, editable, onCorrect, onRegenerate, concealLuckyLoserRoundId }: { tournament: Tournament; editable: boolean; onCorrect: (roundId: string, match: Match) => void; onRegenerate: (roundId: string) => void; concealLuckyLoserRoundId: string | null }) { return <div className="history-list">{t.rounds.map(round => { const done = round.matches.length > 0 && round.matches.every(match => match.status !== 'pending'); return <div className="history-round" key={round.id}><div className="history-round-title"><span>{round.number}</span><b>{round.number}. forduló</b><small>{round.matches.filter(m => m.status === 'completed').length} lejátszott mérkőzés · {round.matches.filter(m => m.status === 'bye').length} erőnyerő</small><span className={`round-state ${done ? 'done' : ''}`}>{done ? 'Befejezett' : 'Folyamatban'}</span>{round.luckyLoserId && !(round.id === concealLuckyLoserRoundId) && <span className="tag lucky-tag">Szerencsés vesztes: {getTeam(t, round.luckyLoserId).name}</span>}{editable && <button className="secondary-button small" onClick={() => onRegenerate(round.id)}>Forduló újrasorsolása</button>}</div><div className="history-results">{round.matches.map(m => <div className="history-result" key={m.id}>{m.status === 'bye' ? <><b>{getTeam(t, m.teamAId!).name}</b><span>Erőnyerő · továbbjutott</span></> : <><b className={m.winnerId === m.teamAId ? 'result-winner' : ''}>{getTeam(t, m.teamAId!).name}</b><span>{m.status === 'pending' ? 'vs.' : m.scoreA !== null ? `${m.scoreA} – ${m.scoreB}` : 'legyőzte'}</span><b className={m.winnerId === m.teamBId ? 'result-winner' : ''}>{getTeam(t, m.teamBId!).name}</b>{editable && m.status === 'completed' && <button className="text-button" onClick={() => onCorrect(round.id, m)}>Eredmény javítása</button>}</>}</div>)}</div></div>})}</div> }
function Bracket({ tournament: t }: { tournament: Tournament }) {
  const graph = useMemo(() => mapBracket(t), [t])
  const viewport = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null)
  const [zoom, setZoom] = useState(1)
  const cardWidth = 224, columnGap = 66, columnStride = cardWidth + columnGap, rowStride = 88, cardHeight = 70, headingHeight = 38
  const maxRows = Math.max(1, ...graph.rounds.map(round => round.matches.length))
  const canvasHeight = Math.max(205, headingHeight + maxRows * rowStride + 24)
  const hasChampion = Boolean(graph.championId && graph.championFromMatchId)
  const canvasWidth = Math.max(300, graph.rounds.length * columnStride - columnGap + (hasChampion ? columnStride : 24))
  const positions = new Map<string, { x: number; y: number }>()
  graph.rounds.forEach((round, roundIndex) => {
    const columnHeight = round.matches.length * rowStride
    const startY = headingHeight + (canvasHeight - headingHeight - 24 - columnHeight) / 2
    round.matches.forEach((match, matchIndex) => positions.set(match.id, { x: roundIndex * columnStride, y: startY + matchIndex * rowStride }))
  })
  const fitToView = () => { const element = viewport.current; if (element) setZoom(Math.max(.25, Math.min(1, (element.clientWidth - 28) / canvasWidth, (element.clientHeight - 28) / canvasHeight))) }
  const resetView = () => { setZoom(1); viewport.current?.scrollTo({ left: 0, top: 0, behavior: 'smooth' }) }
  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => { if (event.pointerType !== 'mouse' || event.button !== 0) return; drag.current = { x: event.clientX, y: event.clientY, left: event.currentTarget.scrollLeft, top: event.currentTarget.scrollTop }; event.currentTarget.setPointerCapture(event.pointerId) }
  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => { if (!drag.current) return; event.currentTarget.scrollLeft = drag.current.left - (event.clientX - drag.current.x); event.currentTarget.scrollTop = drag.current.top - (event.clientY - drag.current.y) }
  const onPointerEnd = () => { drag.current = null }
  return <div className="surface-card bracket-card">
    <div className="bracket-toolbar"><div className="surface-heading"><div className="section-icon blue"><Shuffle size={18}/></div><div><h2>Ágrajz</h2><p>{t.rounds.length} generált forduló · {completedRoundCount(t)} befejezett · csak tényleges továbbjutási utak</p></div></div><div className="bracket-tools"><button aria-label="Nagyítás" title="Nagyítás" onClick={() => setZoom(v => Math.min(1.6, v + .1))}><ZoomIn size={16}/></button><span>{Math.round(zoom * 100)}%</span><button aria-label="Kicsinyítés" title="Kicsinyítés" onClick={() => setZoom(v => Math.max(.25, v - .1))}><ZoomOut size={16}/></button><button aria-label="Képernyőhöz igazítás" title="Képernyőhöz igazítás" onClick={fitToView}><Maximize2 size={15}/></button><button aria-label="Nézet alaphelyzetbe" title="Nézet alaphelyzetbe" onClick={resetView}><RotateCcw size={15}/></button></div></div>
    {graph.rounds.length === 0 ? <div className="quiet-empty">Az ágrajz az első forduló sorsolása után jelenik meg.</div> :
      <div className="bracket-viewport" ref={viewport} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerEnd} onPointerCancel={onPointerEnd} aria-label="Nagyítható és mozgatható bajnoki ágrajz">
        <div className="bracket-canvas-space" style={{ width: canvasWidth * zoom, height: canvasHeight * zoom }}>
          <div className="bracket-canvas" style={{ width: canvasWidth, height: canvasHeight, transform: `scale(${zoom})` }}>
            <svg className="bracket-connectors" width={canvasWidth} height={canvasHeight} aria-label="A továbbjutási kapcsolatokat jelölő vonalak">
              {graph.edges.map(edge => {
                const source = positions.get(edge.fromMatchId)
                const destination = edge.toMatchId ? positions.get(edge.toMatchId) : null
                if (!source) return null
                const x1 = source.x + cardWidth, y1 = source.y + cardHeight / 2
                const x2 = destination ? destination.x : (graph.rounds.length - 1) * columnStride + columnStride, y2 = destination ? destination.y + cardHeight / 2 : y1
                const midX = x1 + (x2 - x1) / 2
                const teamName = getTeam(t, edge.teamId).name
                return <g key={edge.id} className={`bracket-edge ${edge.kind}`}><title>{edge.kind === 'lucky-loser' ? `${teamName}: szerencsés vesztesként visszatért, majd belépett a következő mérkőzésbe.` : edge.kind === 'bye' ? `${teamName}: erőnyerőként továbbjutott a következő mérkőzésbe.` : edge.kind === 'champion' ? `${teamName}: bajnok.` : `${teamName}: a mérkőzés győzteseként továbbjutott.`}</title><path d={`M ${x1} ${y1} H ${midX} V ${y2} H ${x2}`} fill="none"/><circle cx={x2} cy={y2} r="3"/>{edge.kind === 'lucky-loser' && <text x={midX} y={(y1 + y2) / 2 - 7} textAnchor="middle">↩ Szerencsés vesztes</text>}</g>
              })}
            </svg>
            {graph.rounds.map((round, roundIndex) => <section className="bracket-column" key={round.id} style={{ left: roundIndex * columnStride, width: cardWidth }} aria-label={`${round.number}. forduló`}>
              <h3>{round.number}. forduló <span>{round.matches.length} mérkőzés</span></h3>
              {round.matches.map(match => { const pos = positions.get(match.id)!; return <BracketMatch key={match.id} tournament={t} match={match} style={{ left: 0, top: pos.y, width: cardWidth, height: cardHeight }} roundIndex={roundIndex} /> })}
            </section>)}
            {hasChampion && graph.championId && graph.championFromMatchId && (() => { const source = positions.get(graph.championFromMatchId)!; return <div className="bracket-champion-node" style={{ left: (graph.rounds.length - 1) * columnStride + columnStride, top: source.y + cardHeight / 2 - 36, width: cardWidth }}><Award size={18}/><small>BAJNOKCSAPAT</small><b>{getTeam(t, graph.championId).name}</b></div> })()}
          </div>
        </div>
      </div>}
    <div className="bracket-legend"><span><i className="legend-winner"/> Továbbjutás</span><span><i className="legend-lucky"/> Szerencsés vesztes visszatérése</span><span><i className="legend-bye"/> Erőnyerő</span><span><i className="legend-eliminated"/> Kiesett csapat</span></div>
  </div>
}

function BracketMatch({ tournament, match, style, roundIndex }: { tournament: Tournament; match: Match; style: React.CSSProperties; roundIndex: number }) {
  const a = match.teamAId ? getTeam(tournament, match.teamAId) : null
  const b = match.teamBId ? getTeam(tournament, match.teamBId) : null
  const previousLuckyLoser = roundIndex > 0 ? tournament.rounds[roundIndex - 1]?.luckyLoserId : null
  const selectedLuckyLoser = tournament.rounds[roundIndex]?.luckyLoserId ?? null
  const row = (team: typeof a, score: number | null) => <div className={`bracket-team-row ${team && match.winnerId === team.id ? 'is-winner' : match.status === 'completed' && team?.id !== selectedLuckyLoser ? 'is-eliminated' : ''} ${team && team.id === previousLuckyLoser ? 'is-lucky' : ''} ${team && team.id === selectedLuckyLoser ? 'is-lucky-selected' : ''}`}><span className="bracket-team-name">{team?.name ?? (match.status === 'bye' ? 'Nincs ellenfél' : '—')}</span>{team && team.id === previousLuckyLoser && <span className="bracket-mini-tag">VISSZATÉRT</span>}{team && team.id === selectedLuckyLoser && <span className="bracket-mini-tag">SZERENCSÉS</span>}{score !== null && <strong>{score}</strong>}</div>
  return <article className={`bracket-match-card ${match.status === 'bye' ? 'is-bye' : ''} ${match.status === 'pending' ? 'is-pending' : ''}`} style={style} aria-label={`${a?.name ?? 'Csapat'}${b ? ` – ${b.name}` : ' – erőnyerő'}`}>
    <div className="bracket-match-top"><span>{match.status === 'bye' ? 'ERŐNYERŐ' : match.status === 'pending' ? 'FOLYAMATBAN' : 'LEZÁRVA'}</span>{match.status === 'bye' && <Check size={12}/>}</div>
    {row(a, match.scoreA)}
    {b ? row(b, match.scoreB) : <div className="bracket-bye-note">Automatikus továbbjutás</div>}
  </article>
}

function ThirdPlaceCard({ tournament, match, scores, setScores, editable, onSave, onCorrect }: { tournament: Tournament; match: Match; scores: Record<string, [string, string]>; setScores: React.Dispatch<React.SetStateAction<Record<string, [string, string]>>>; editable: boolean; onSave: (winnerId: string) => void; onCorrect: () => void }) {
  return <div className="surface-card bronze-match-card"><div className="surface-heading"><div className="section-icon gold-mark"><Award size={18}/></div><div><h2>Bronzmérkőzés</h2><p>A 3. helyért · a két elődöntő vesztese között</p></div><span className="tag bronze-tag">3. HELY</span></div><MatchCard match={match} t={tournament} scores={scores} setScores={setScores} editable={editable && match.status === 'pending'} onSave={onSave}/>{editable && match.status === 'completed' && <div className="action-row"><button className="secondary-button" onClick={onCorrect}>Bronzeredmény javítása</button></div>}</div>
}

function TournamentResults({ tournament }: { tournament: Tournament }) {
  const places = getTournamentPlaces(tournament)
  const teamName = (id: string | null) => id ? getTeam(tournament, id).name : null
  if (tournament.rankingMode === 'top1') return <div className="champion-card"><div className="confetti">✦　✧　✦</div><div className="champion-icon"><Trophy size={35}/></div><span className="eyebrow">A BAJNOKSÁG VÉGET ÉRT</span><h2>Bajnokcsapat!</h2><h3>{teamName(places.first)}</h3><div className="champion-stats"><span><b>{tournament.teams.length}</b> nevezett csapat</span><span><b>{completedRoundCount(tournament)}</b> befejezett forduló</span></div><div className="champion-actions"><button className="secondary-button" onClick={() => exportJson(tournament)}><Download size={16}/> Exportálás</button></div></div>
  return <div className="ranking-results"><div className="results-heading"><div className="champion-icon"><Trophy size={28}/></div><span className="eyebrow">A BAJNOKSÁG VÉGET ÉRT</span><h2>Végeredmény · TOP 3</h2></div><div className="ranking-podium"><div className="podium-place silver"><span>2.</span><small>EZÜST</small><b>{teamName(places.second) ?? '—'}</b></div><div className="podium-place gold"><span><Trophy size={19}/> 1.</span><small>ARANY</small><b>{teamName(places.first) ?? '—'}</b></div><div className="podium-place bronze"><span>3.</span><small>BRONZ</small><b>{teamName(places.third) ?? (places.thirdPlaceUndetermined ? 'Nem meghatározható' : '—')}</b></div></div>{places.thirdPlaceUndetermined && <p className="ranking-note">A sorsolásban nem volt két lejátszott elődöntő, ezért harmadik helyezettet nem jelöltünk ki.</p>}<div className="champion-actions"><button className="secondary-button" onClick={() => exportJson(tournament)}><Download size={16}/> Exportálás</button></div></div>
}

function exportJson(t: Tournament) { const blob = new Blob([JSON.stringify({ archiveSchemaVersion: 1, exportedAt: new Date().toISOString(), tournament: t }, null, 2)], { type: 'application/json' }); download(blob, `${slug(t.name)}-archivum.json`) }
function exportCsv(t: Tournament) {
  const esc = (value: unknown) => `"${String(value ?? '').replaceAll('"', '""')}"`
  const rows: (string | number)[][] = [['Bajnokság', 'Forduló', 'Mérkőzés', 'A csapat', 'B csapat', 'A pont', 'B pont', 'Győztes', 'Esemény']]
  for (const round of t.rounds) for (const [index, match] of round.matches.entries()) {
    const a = match.teamAId ? getTeam(t, match.teamAId).name : '', b = match.teamBId ? getTeam(t, match.teamBId).name : ''
    rows.push([t.name, round.number, index + 1, a, b, match.scoreA ?? '', match.scoreB ?? '', match.winnerId ? getTeam(t, match.winnerId).name : '', match.status === 'bye' ? 'Erőnyerő' : 'Mérkőzés'])
  }
  for (const round of t.rounds) if (round.luckyLoserId) rows.push([t.name, round.number, '', '', '', '', '', getTeam(t, round.luckyLoserId).name, 'Szerencsés vesztes'])
  if (t.thirdPlaceMatch) {
    const match = t.thirdPlaceMatch
    rows.push([t.name, 'Bronzmérkőzés', '', match.teamAId ? getTeam(t, match.teamAId).name : '', match.teamBId ? getTeam(t, match.teamBId).name : '', match.scoreA ?? '', match.scoreB ?? '', match.winnerId ? getTeam(t, match.winnerId).name : '', '3. helyért'])
  }
  download(new Blob(['\uFEFF', rows.map(row => row.map(esc).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }), `${slug(t.name)}-eredmenyek.csv`)
}
function download(blob: Blob, name: string) { const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = name; link.click(); URL.revokeObjectURL(url) }
function slug(value: string) { return value.toLocaleLowerCase('hu').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-') || 'bajnoksag' }

function LoginDialog({ onClose, onLogin }: { onClose: () => void; onLogin: (identifier: string, password: string) => Promise<void> }) {
  const [mode, setMode] = useState<'hok' | 'admin'>('hok')
  const [identifier, setIdentifier] = useState('hok')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const changeMode = (next: 'hok' | 'admin') => { setMode(next); setIdentifier(next === 'hok' ? 'hok' : ''); setPassword(''); setError('') }
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setError('')
    if (mode === 'hok' && identifier.trim().toLocaleLowerCase('hu') !== 'hok') { setError('A HÖK felhasználónév: hok.'); return }
    setLoading(true)
    try { await onLogin(identifier, password) }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Nem sikerült bejelentkezni. Ellenőrizd az adatokat, majd próbáld újra.') }
    finally { setLoading(false) }
  }
  return <Dialog onClose={onClose} title="Szervezői belépés">
    <p className="dialog-copy">A bajnokságok módosításához hitelesített szervezői fiók szükséges.</p>
    <div className="login-mode" role="tablist" aria-label="Bejelentkezés módja">
      <button type="button" role="tab" aria-selected={mode === 'hok'} className={mode === 'hok' ? 'selected' : ''} onClick={() => changeMode('hok')}>HÖK szervező</button>
      <button type="button" role="tab" aria-selected={mode === 'admin'} className={mode === 'admin' ? 'selected' : ''} onClick={() => changeMode('admin')}>Adminisztrátor</button>
    </div>
    <form className="dialog-form" onSubmit={submit}>
      <label>{mode === 'hok' ? 'Felhasználónév' : 'E-mail cím'}<input required autoFocus type={mode === 'hok' ? 'text' : 'email'} autoComplete="username" autoCapitalize="none" spellCheck={false} value={identifier} onChange={event => { setIdentifier(event.target.value); setError('') }} placeholder={mode === 'hok' ? 'hok' : 'nev@pelda.hu'}/></label>
      <label>Jelszó<input required type="password" autoComplete="current-password" value={password} onChange={event => { setPassword(event.target.value); setError('') }}/></label>
      {error && <p className="login-error" role="alert">{error}</p>}
      <button className="primary-button full" type="submit" disabled={loading}>{loading ? 'Bejelentkezés…' : <><LogIn size={16}/> Bejelentkezés</>}</button>
    </form>
  </Dialog>
}
function CreateDialog({ onClose, onCreate }: { onClose: () => void; onCreate: (v: { name: string; scoring: 'winner' | 'score'; visibility: 'public' | 'private'; maxTeamSize: number; rankingMode: 'top1' | 'top3'; format: 'knockout' | 'roundRobin' }) => Promise<void> }) {
  const [name, setName] = useState('')
  const [scoring, setScoring] = useState<'winner' | 'score'>('winner')
  const [visibility, setVisibility] = useState<'public' | 'private'>('private')
  const [maxTeamSize, setMaxTeamSize] = useState(2)
  const [rankingMode, setRankingMode] = useState<'top1' | 'top3'>('top1')
  const [format, setFormat] = useState<'knockout' | 'roundRobin'>('knockout')
  const segment = (label: string, selected: boolean, choose: () => void) => <button type="button" role="radio" aria-checked={selected} className={`segment-option ${selected ? 'selected' : ''}`} onClick={choose}>{label}</button>
  return <Dialog className="create-dialog" onClose={onClose} title="Új bajnokság"><form className="dialog-form create-form" onSubmit={event => { event.preventDefault(); if (!Number.isSafeInteger(maxTeamSize) || maxTeamSize < 1) return; void onCreate({ name: name.trim(), scoring, visibility, maxTeamSize, rankingMode, format }) }}>
    <label className="create-name">Bajnokság neve<input autoFocus required minLength={2} maxLength={80} placeholder="Pl. Krucsa-kupa" value={name} onChange={event => setName(event.target.value)}/></label>
    <fieldset className="segment-field"><legend>Bajnokság formátuma</legend><div className="segment-group" role="radiogroup" aria-label="Bajnokság formátuma">{segment('Egyenes kieséses', format === 'knockout', () => setFormat('knockout'))}{segment('Körmérkőzés + helyosztók', format === 'roundRobin', () => setFormat('roundRobin'))}</div><small className="field-hint">A meglévő egyenes kieséses mód minden funkciója változatlanul elérhető.</small></fieldset>
    <fieldset className="segment-field"><legend>Maximum játékos csapatonként</legend><div className="segment-group" role="radiogroup" aria-label="Maximum játékos csapatonként">{[1, 2, 3, 4].map(size => segment(String(size), maxTeamSize === size, () => setMaxTeamSize(size)))}</div><label className="custom-size">Egyéni létszám<input type="number" min="1" step="1" required value={maxTeamSize} onChange={event => setMaxTeamSize(Number(event.target.value))}/></label><small className="field-hint">A csapat ennél kevesebb taggal is nevezhető.</small></fieldset>
    {format === 'knockout' && <fieldset className="segment-field"><legend>Helyezések meghatározása</legend><div className="segment-group" role="radiogroup" aria-label="Helyezések meghatározása">{segment('Csak győztes · TOP 1', rankingMode === 'top1', () => setRankingMode('top1'))}{segment('Dobogó · TOP 3', rankingMode === 'top3', () => setRankingMode('top3'))}</div><small className="field-hint">TOP 3 indításához legalább 3 csapat szükséges. Bronzmérkőzés csak két valódi elődöntő-vesztessel lehetséges.</small></fieldset>}
    <fieldset className="segment-field"><legend>Pontozás módja</legend><div className="segment-group" role="radiogroup" aria-label="Pontozás módja">{segment('Csak győztes', scoring === 'winner', () => setScoring('winner'))}{segment('Pontszámos', scoring === 'score', () => setScoring('score'))}</div></fieldset>
    <fieldset className="segment-field"><legend>Láthatóság</legend><div className="segment-group" role="radiogroup" aria-label="Láthatóság">{segment('Privát', visibility === 'private', () => setVisibility('private'))}{segment('Nyilvános', visibility === 'public', () => setVisibility('public'))}</div></fieldset>
    <div className="create-actions"><button className="secondary-button" type="button" onClick={onClose}>Mégse</button><button className="primary-button" type="submit"><Plus size={16}/> Bajnokság létrehozása</button></div>
  </form></Dialog>
}
function ImportDialog({ onClose, onImport, notify }: { onClose: () => void; onImport: (t: Tournament) => void; notify: (kind: Toast['kind'], text: string) => void }) { return <Dialog onClose={onClose} title="Archívum importálása"><p className="dialog-copy">Válassz egy korábban exportált JSON fájlt. Az archívum csak ebben a böngészőben nyílik meg, nem kerül fel a Firebase-re.</p><label className="upload-box"><FileUp size={24}/><b>JSON fájl kiválasztása</b><span>Legfeljebb 10 MB · offline megtekinthető</span><input type="file" accept="application/json,.json" onChange={async e => { const file = e.target.files?.[0]; if (!file) return; try { if (file.size > 10 * 1024 * 1024) throw new Error('A fájl mérete meghaladja a 10 MB-ot.'); const parsed = JSON.parse(await file.text()) as { tournament?: unknown }; onImport(importArchive(parsed.tournament ?? parsed)) } catch (error) { notify('error', error instanceof Error ? `Az archívum nem érvényes: ${error.message}` : 'Az archívum nem olvasható.') } }}/></label></Dialog> }
function OrganizerDialog({ onClose, onSave }: { onClose: () => void; onSave: (uid: string, enabled: boolean) => Promise<void> }) { const [uid, setUid] = useState(''), [enabled, setEnabled] = useState(true); return <Dialog onClose={onClose} title="Szervezők kezelése"><p className="dialog-copy">Add meg a Firebase Authentication UID-t. A fióknak előbb létre kell jönnie a Firebase Authenticationben.</p><form className="dialog-form" onSubmit={e => { e.preventDefault(); void onSave(uid.trim(), enabled) }}><label>Felhasználói UID<input required minLength={5} value={uid} onChange={e => setUid(e.target.value)} placeholder="Firebase Auth UID" autoComplete="off"/></label><label>Lépés<select value={enabled ? 'grant' : 'revoke'} onChange={e => setEnabled(e.target.value === 'grant')}><option value="grant">Szervezői hozzáférés megadása</option><option value="revoke">Szervezői hozzáférés visszavonása</option></select></label><button className="primary-button full" type="submit"><Settings size={16}/> Módosítás mentése</button></form></Dialog> }
function DeleteTournamentDialog({ tournament, onClose, onBackup, onDelete }: { tournament: Tournament; onClose: () => void; onBackup: () => void; onDelete: () => Promise<boolean> }) {
  const [typedName, setTypedName] = useState(''), [busy, setBusy] = useState(false)
  const matches = typedName === tournament.name
  return <Dialog onClose={busy ? () => {} : onClose} title="Bajnokság törlése">
    <div className="delete-warning"><strong>Biztosan törölni szeretnéd ezt a bajnokságot? A művelet nem vonható vissza.</strong><p><b>{tournament.name}</b> minden csapata, mérkőzése, eredménye, BYE és Lucky Loser sorsolása, valamint teljes előzménye véglegesen törlődik.</p></div>
    <button className="secondary-button full delete-backup" type="button" onClick={onBackup}><Download size={16}/> Biztonsági mentés letöltése</button>
    <form className="dialog-form" onSubmit={async event => { event.preventDefault(); if (!matches || busy) return; setBusy(true); try { if (await onDelete()) onClose() } finally { setBusy(false) } }}>
      <label>A megerősítéshez írd be pontosan a bajnokság nevét: <input autoFocus autoComplete="off" value={typedName} onChange={event => setTypedName(event.target.value)} /></label>
      <div className="create-actions"><button className="secondary-button" type="button" disabled={busy} onClick={onClose}>Mégse</button><button className="danger-button" type="submit" disabled={!matches || busy}><Trash2 size={16}/>{busy ? 'Törlés…' : 'Végleges törlés'}</button></div>
    </form>
  </Dialog>
}
function Dialog({ children, onClose, title, className = '' }: { children: React.ReactNode; onClose: () => void; title: string; className?: string }) { useEffect(() => { const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }; window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey) }, [onClose]); return <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}><motion.div className={`dialog ${className}`} role="dialog" aria-modal="true" aria-label={title} initial={{ opacity: 0, y: 12, scale: .985 }} animate={{ opacity: 1, y: 0, scale: 1 }}><div className="dialog-heading"><h2>{title}</h2><button className="icon-button" onClick={onClose} aria-label="Bezárás"><X size={18}/></button></div>{children}</motion.div></div> }

createRoot(document.getElementById('root')!).render(<React.StrictMode><App/></React.StrictMode>)
