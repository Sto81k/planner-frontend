import React, { useState, useEffect } from 'react';
import { Panel, Group, Separator } from 'react-resizable-panels';
import './App.css';
import TasksList from './components/TasksList';
import PlansTimeline from './components/PlansTimeline';
import CalendarGrid from './components/CalendarGrid';
import NotionClone from './components/NotionClone';
import AnalyticsDashboard from './components/AnalyticsDashboard';

// Оголошуємо ручку ресайзу ТІЛЬКИ ОДИН РАЗ, використовуючи правильний компонент з бібліотеки
const ResizeHandle = () => <Separator className="resize-handle" />;

export default function App() {
  // === Стан Авторизації ===
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  // ... далі йде твій код без змін
  const [isLoginMode, setIsLoginMode] = useState(true);
  const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';

  // Дані форми
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authSuccess, setAuthSuccess] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  // === Стан Вкладок ===
  const [leftTab, setLeftTab] = useState('plans');
  const [rightTab, setRightTab] = useState('tasks');

  // === Стан Глобального очищення (System Management) ===
  // === Стан Глобального очищення (System Management) ===
  const [isCleanupOpen, setIsCleanupOpen] = useState(false);
  const [mobileTab, setMobileTab] = useState('calendar');

  // ДОДАНО: Стейт для форми очищення
  const [cleanupForm, setCleanupForm] = useState({
    fromDate: '',
    toDate: '',
    modules: { calendar: true, tasks: true, plans: false, notes: false }
  });

  const [isCleaning, setIsCleaning] = useState(false);

  // ДОДАНО: Функція очищення
  const handleCleanup = async () => {
    if (!cleanupForm.fromDate || !cleanupForm.toDate) {
      alert('Будь ласка, оберіть початкову та кінцеву дати!');
      return;
    }

    const confirmDelete = window.confirm(`УВАГА! Ви збираєтесь видалити дані з ${cleanupForm.fromDate} по ${cleanupForm.toDate}. Цю дію НЕМОЖЛИВО скасувати. Продовжити?`);
    if (!confirmDelete) return;

    setIsCleaning(true);
    const token = localStorage.getItem('token');
    
    try {
      const response = await fetch(`${API_URL}/api/system/cleanup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify(cleanupForm)
      });
      const data = await response.json();
      
      if (response.ok) {
        alert(`${data.message}\nВидалено записів:\nКалендар: ${data.stats.calendar || 0}\nЗадачі: ${data.stats.tasks || 0}\nПлани: ${data.stats.plans || 0}\nNotion: ${data.stats.notes || 0}`);
        setIsCleanupOpen(false);
        // Перезавантажуємо сторінку, щоб всі компоненти (Аналітика, Календар) підтягнули чисті дані
        window.location.reload(); 
      } else {
        alert(data.message || 'Сталася помилка');
      }
    } catch (err) {
      console.error(err);
      alert('Помилка з\'єднання з сервером');
    } finally {
      setIsCleaning(false);
    }
  };

  // --- ПЕРЕВІРКА ТОКЕНА ПРИ ЗАВАНТАЖЕННІ ---
  useEffect(() => {
    const token = localStorage.getItem('token');
    if (token) {
      setIsAuthenticated(true);
    }
  }, []);

  useEffect(() => {
    // Кожні 10 хвилин робимо запит, щоб Render не спав
    const interval = setInterval(() => {
      fetch(`${API_URL}/api/health`).catch(err => console.log(err));
    }, 10 * 60 * 1000); // 10 хвилин
    
    // Очищення інтервалу при розмонтуванні компонента
    return () => clearInterval(interval);
  }, [API_URL]);

  // --- ОБРОБНИК АВТОРИЗАЦІЇ (Зв'язок з бекендом) ---
  const handleAuth = async (e) => {
    e.preventDefault();
    setAuthError('');
    setAuthSuccess('');
    setIsLoading(true);

    const endpoint = isLoginMode ? '/api/auth/login' : '/api/auth/register';
    const body = isLoginMode ? { email, password } : { name, email, password };

    try {
      const response = await fetch(`${API_URL}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || 'Помилка авторизації');
      }

      if (isLoginMode) {
        // Успішний вхід
        localStorage.setItem('token', data.token);
        localStorage.setItem('user', JSON.stringify(data.user));
        setIsAuthenticated(true);
      } else {
        // Успішна реєстрація
        setAuthSuccess('Акаунт успішно створено! Тепер ви можете увійти.');
        setIsLoginMode(true);
        setPassword('');
      }
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setIsAuthenticated(false);
    setIsCleanupOpen(false);
  };


  // --- ЕКРАН АВТОРИЗАЦІЇ ---
  if (!isAuthenticated) {
    return (
      <div className="auth-wrapper">
        <div className="auth-card">
          <h2>{isLoginMode ? 'Вхід в систему' : 'Реєстрація'}</h2>
          <p className="auth-subtitle">Керуйте своїм часом професійно</p>
          
          {authError && <div style={{ color: '#d93025', fontSize: '14px', marginBottom: '15px', padding: '10px', backgroundColor: '#fce8e6', borderRadius: '6px' }}>{authError}</div>}
          {authSuccess && <div style={{ color: '#1e8e3e', fontSize: '14px', marginBottom: '15px', padding: '10px', backgroundColor: '#e6f4ea', borderRadius: '6px' }}>{authSuccess}</div>}
          
          <form onSubmit={handleAuth}>
            {!isLoginMode && (
              <input type="text" placeholder="Ваше ім'я" required className="auth-input" value={name} onChange={e => setName(e.target.value)} />
            )}
            <input type="email" placeholder="Email" required className="auth-input" value={email} onChange={e => setEmail(e.target.value)} />
            <input type="password" placeholder="Пароль" required className="auth-input" value={password} onChange={e => setPassword(e.target.value)} />
            <button type="submit" className="auth-submit-btn" disabled={isLoading}>
              {isLoading ? 'Зачекайте...' : (isLoginMode ? 'Увійти' : 'Створити акаунт')}
            </button>
          </form>
          <p className="auth-switch" onClick={() => { setIsLoginMode(!isLoginMode); setAuthError(''); setAuthSuccess(''); }}>
            {isLoginMode ? 'Немає акаунту? Зареєструватися' : 'Вже є акаунт? Увійти'}
          </p>
        </div>
      </div>
    );
  }

  // --- ОСНОВНА ПРОГРАМА ---
  return (
    <>
      <div className="desktop-panels">
      {/* Замість PanelGroup використовуємо Group, замість direction - orientation */}
      <Group orientation="horizontal">
        
        {/* Розміри тепер у рядках з відсотками */}
        <Panel defaultSize="25%" minSize="20%">
          {/* Твій компонент, наприклад <PlansTimeline /> */}
        </Panel>

        <ResizeHandle />

        <Panel defaultSize="50%" minSize="30%">
          {/* Твій компонент, наприклад <CalendarGrid /> */}
        </Panel>

        <ResizeHandle />

        <Panel defaultSize="25%" minSize="20%">
          {/* Твій компонент, наприклад <TasksList /> */}
        </Panel>

      </Group>
    </div>

      {/* МОБІЛЬНА ВЕРСІЯ (Вкладки) */}
      <div className="mobile-container">
        {mobileTab === 'plans' && <PlansTimeline />}
        {mobileTab === 'calendar' && <CalendarGrid />}
        {mobileTab === 'tasks' && <TasksList />}
        {mobileTab === 'notes' && <NotionClone />}
        {mobileTab === 'analytics' && <AnalyticsDashboard />}
      </div>

      {/* МОБІЛЬНЕ МЕНЮ */}
      <nav className="mobile-nav">
        <button className={`mobile-nav-btn ${mobileTab === 'plans' ? 'active' : ''}`} onClick={() => setMobileTab('plans')}>🎯<span>Плани</span></button>
        <button className={`mobile-nav-btn ${mobileTab === 'tasks' ? 'active' : ''}`} onClick={() => setMobileTab('tasks')}>✅<span>Задачі</span></button>
        <button className={`mobile-nav-btn ${mobileTab === 'calendar' ? 'active' : ''}`} onClick={() => setMobileTab('calendar')}>📅<span>Календар</span></button>
        <button className={`mobile-nav-btn ${mobileTab === 'notes' ? 'active' : ''}`} onClick={() => setMobileTab('notes')}>📝<span>Notion</span></button>
        <button className={`mobile-nav-btn ${mobileTab === 'analytics' ? 'active' : ''}`} onClick={() => setMobileTab('analytics')}>📊<span>Аналітика</span></button>
      </nav>

      <Group orientation="horizontal" style={{ height: '100vh', width: '100vw' }}>
        
        {/* ПЕРША (ЛІВА) КОЛОНКА */}
        <Panel defaultSize={25} minSize={15} style={{ display: 'flex', flexDirection: 'column', backgroundColor: '#fff' }}>
          <div className="column-header">
            <div className="tabs">
              <button className={`tab-button ${leftTab === 'plans' ? 'active' : ''}`} onClick={() => setLeftTab('plans')}>Плани</button>
              <button className={`tab-button ${leftTab === 'analytics' ? 'active' : ''}`} onClick={() => setLeftTab('analytics')}>Аналітика</button>
            </div>
          </div>
          <div style={{ flex: 1, overflowY: 'auto', padding: '15px' }}>
            {leftTab === 'plans' ? <PlansTimeline /> : <AnalyticsDashboard />}
          </div>
        </Panel>

        <ResizeHandle />

        {/* ДРУГА (ЦЕНТРАЛЬНА) КОЛОНКА */}
        <Panel defaultSize={50} minSize={30} style={{ display: 'flex', flexDirection: 'column', backgroundColor: '#fff' }}>
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', borderLeft: '1px solid #e0e0e0', borderRight: '1px solid #e0e0e0', overflow: 'hidden' }}>
            <CalendarGrid />
          </div>
        </Panel>

        <ResizeHandle />

        {/* ТРЕТЯ (ПРАВА) КОЛОНКА */}
        <Panel defaultSize={25} minSize={15} style={{ display: 'flex', flexDirection: 'column', backgroundColor: '#fff' }}>
          <div className="column-header">
            <div className="tabs">
              <button className={`tab-button ${rightTab === 'tasks' ? 'active' : ''}`} onClick={() => setRightTab('tasks')}>Завдання</button>
              <button className={`tab-button ${rightTab === 'notes' ? 'active' : ''}`} onClick={() => setRightTab('notes')}>Notion</button>
            </div>
          </div>
          <div style={{ flex: 1, overflowY: 'auto', padding: rightTab === 'notes' ? '0' : '15px' }}>
            {rightTab === 'tasks' ? <TasksList /> : <NotionClone />}
          </div>
        </Panel>
      </Group>

      {/* ПЛАВАЮЧА КНОПКА (СИСТЕМНЕ КЕРУВАННЯ) */}
      <button className="global-fab-btn" onClick={() => setIsCleanupOpen(true)} title="Керування системою">⚙️</button>

      {/* МОДАЛЬНЕ ВІКНО КЕРУВАННЯ / ВИДАЛЕННЯ ДАНИХ */}
      {isCleanupOpen && (
        <div className="global-modal-overlay" onMouseDown={() => setIsCleanupOpen(false)}>
          <div className="global-modal-content" onMouseDown={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
              <h3 style={{ margin: 0 }}>Керування системою</h3>
              <button onClick={handleLogout} style={{ background: 'none', border: 'none', color: '#d93025', cursor: 'pointer', fontWeight: 'bold', fontSize: '14px', textDecoration: 'underline' }}>Вийти з акаунта</button>
            </div>
            <p className="cleanup-desc" style={{color: '#d93025', fontWeight: '500'}}>Увага: видалення даних з бази звільняє пам'ять, але цю дію неможливо скасувати.</p>
            
            <div className="cleanup-form">
              <div className="cleanup-row">
                <label>З дати:</label>
                <input type="date" value={cleanupForm.fromDate} onChange={e => setCleanupForm({...cleanupForm, fromDate: e.target.value})} />
              </div>
              <div className="cleanup-row">
                <label>По дату:</label>
                <input type="date" value={cleanupForm.toDate} onChange={e => setCleanupForm({...cleanupForm, toDate: e.target.value})} />
              </div>

              <div className="cleanup-modules">
                <h4>Модулі для очищення:</h4>
                <label><input type="checkbox" checked={cleanupForm.modules.calendar} onChange={e => setCleanupForm({...cleanupForm, modules: {...cleanupForm.modules, calendar: e.target.checked}})} /> Календар (Події та повторення)</label>
                <label><input type="checkbox" checked={cleanupForm.modules.tasks} onChange={e => setCleanupForm({...cleanupForm, modules: {...cleanupForm.modules, tasks: e.target.checked}})} /> Завдання (To-Do list)</label>
                <label><input type="checkbox" checked={cleanupForm.modules.plans} onChange={e => setCleanupForm({...cleanupForm, modules: {...cleanupForm.modules, plans: e.target.checked}})} /> Плани (Цілі та підцілі)</label>
                <label><input type="checkbox" checked={cleanupForm.modules.notes} onChange={e => setCleanupForm({...cleanupForm, modules: {...cleanupForm.modules, notes: e.target.checked}})} /> Notion (Сторінки та нотатки)</label>
              </div>
            </div>

            <div className="modal-actions" style={{ marginTop: '25px' }}>
              <button className="btn-cancel" onClick={() => setIsCleanupOpen(false)} disabled={isCleaning}>Скасувати</button>
              <button className="btn-danger" onClick={handleCleanup} disabled={isCleaning}>
                {isCleaning ? 'Видалення...' : 'Видалити назавжди'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}