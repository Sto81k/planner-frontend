import React, { useState, useEffect, useMemo } from 'react';
import './AnalyticsDashboard.css';

export default function AnalyticsDashboard() {
  const [period, setPeriod] = useState('month');
  const [dbData, setDbData] = useState({ goals: [], tasks: [], events: [], categories: [] });
  const [isLoading, setIsLoading] = useState(true);
  const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';
  
  // --- 1. ЗАВАНТАЖЕННЯ ВСІХ ДАНИХ З БЕКЕНДУ ---
  useEffect(() => {
    const token = localStorage.getItem('token');
    const headers = { 'Authorization': `Bearer ${token}` };

    Promise.all([
      fetch(`${API_URL}/api/goals`, { headers }).then(res => res.json()),
      fetch(`${API_URL}/api/tasks`, { headers }).then(res => res.json()),
      fetch(`${API_URL}/api/calendar/events`, { headers }).then(res => res.json()),
      fetch(`${API_URL}/api/calendar/categories`, { headers }).then(res => res.json())
    ])
    .then(([goals, tasks, events, categories]) => {
      setDbData({ goals, tasks, events, categories });
      setIsLoading(false);
    })
    .catch(err => {
      console.error('Помилка завантаження аналітики:', err);
      setIsLoading(false);
    });
  }, []);

  // --- 2. ДИНАМІЧНИЙ РОЗРАХУНОК МЕТРИК ЗА ПЕРІОД (ФІЛЬТР "ЧЕРВОНОЇ ЛІНІЇ") ---
  const rawData = useMemo(() => {
    if (isLoading) return null;

    const now = new Date();
    const todayStr = now.toISOString().split('T')[0];
    const currentHour = now.getHours() + now.getMinutes() / 60;

    const periodDays = period === 'week' ? 7 : period === 'month' ? 30 : period === 'year' ? 365 : 10000;
    const cutoffDate = new Date(now.getTime() - periodDays * 24 * 60 * 60 * 1000);

    // Фільтр 1: Відсікаємо все, що старіше за обраний період (напр. старіше місяця)
    const fGoals = dbData.goals.filter(g => new Date(g.createdAt) >= cutoffDate);
    const fTasks = dbData.tasks.filter(t => new Date(t.createdAt) >= cutoffDate);
    const fEventsPeriod = dbData.events.filter(e => new Date(e.date) >= cutoffDate);

    // ФІЛЬТР 2: "ЧЕРВОНА ЛІНІЯ" - Відсікаємо МАЙБУТНЄ
    const pastEvents = fEventsPeriod.filter(e => {
      if (e.date < todayStr) return true; // Вчора і раніше
      if (e.date === todayStr) {
        if (e.isAllDay) return true; // Події на весь день рахуємо
        return e.startHour <= currentHour; // Тільки ті години, які вже минули
      }
      return false; // Майбутні дати ігноруємо
    });

    const pastTasks = fTasks; // Задачі створюються в реальному часі, майбутніх не буває

    // Для цілей рахуємо тільки ті, дедлайн яких ВЖЕ НАСТАВ, АБО які вже ВИКОНАНІ.
    // Якщо дедлайн у 2027 році і ціль не виконана — вона не псує статистику зараз.
    const pastGoals = fGoals.filter(g => g.completed || g.deadline <= todayStr);
    const mainGoals = pastGoals.filter(g => !g.isSubGoal);
    const subGoals = pastGoals.filter(g => g.isSubGoal);

    // Ефективний час у системі (щоб не показувало 380 годин вільного часу на 2-й день реєстрації)
    const allDates = [...dbData.goals, ...dbData.tasks, ...dbData.events].map(i => new Date(i.createdAt || i.date).getTime());
    const firstActivity = allDates.length > 0 ? Math.min(...allDates) : now.getTime();
    const daysInSystem = Math.max(1, Math.ceil((now.getTime() - firstActivity) / (1000 * 3600 * 24)));
    const effectiveDays = Math.min(periodDays, daysInSystem);

    const calcSpeed = (arr) => {
      const comp = arr.filter(g => g.completed);
      if (!comp.length) return 0;
      const diffs = comp.map(g => (new Date(g.updatedAt) - new Date(g.deadline)) / (1000 * 3600 * 24));
      return diffs.reduce((a, b) => a + b, 0) / diffs.length;
    };

    const compTasks = pastTasks.filter(t => t.completed);
    const avgCompletionHours = compTasks.length 
      ? compTasks.reduce((acc, t) => acc + (new Date(t.updatedAt) - new Date(t.createdAt)) / (1000 * 3600), 0) / compTasks.length 
      : 0;

    let plannedHoursTotal = 0;
    let completedHoursTotal = 0;
    let repetitiveTotal = 0;
    let repetitiveCompleted = 0;
    
    const catMap = {};
    dbData.categories.forEach(c => catMap[c._id] = { name: c.name, color: c.color, completed: 0 });
    if (!catMap['1']) catMap['1'] = { name: 'Інше', color: '#1a73e8', completed: 0 };

    const compDates = new Set(); 

    // Використовуємо ТІЛЬКИ МИНУЛІ події
    pastEvents.forEach(e => {
      const dur = e.isAllDay ? 8 : (e.duration || 0); 
      plannedHoursTotal += dur;
      
      if (e.seriesId) {
        repetitiveTotal++;
        if (e.completed) repetitiveCompleted++;
      }

      if (e.completed) {
        completedHoursTotal += dur;
        compDates.add(e.date);
        const catId = catMap[e.categoryId] ? e.categoryId : '1';
        catMap[catId].completed += dur;
      }
    });

    const sortedDates = Array.from(compDates).sort((a, b) => new Date(a) - new Date(b));
    let longestBreakDays = 0;
    for (let i = 1; i < sortedDates.length; i++) {
      const diff = (new Date(sortedDates[i]) - new Date(sortedDates[i-1])) / (1000 * 3600 * 24);
      if (diff > longestBreakDays) longestBreakDays = diff;
    }

    return {
      daysInSystem, effectiveDays,
      goals: {
        mainTotal: mainGoals.length, mainCompleted: mainGoals.filter(g => g.completed).length,
        subTotal: subGoals.length, subCompleted: subGoals.filter(g => g.completed).length,
        avgSpeedMain: calcSpeed(mainGoals),
        avgSpeedSub: calcSpeed(subGoals)
      },
      calendar: {
        plannedHoursTotal, completedHoursTotal,
        categories: Object.values(catMap).filter(c => c.completed > 0),
        repetitiveTotal, repetitiveCompleted,
        longestBreakDays: Math.floor(longestBreakDays)
      },
      tasks: {
        total: pastTasks.length, completed: compTasks.length,
        avgCompletionHours: Math.round(avgCompletionHours)
      }
    };
  }, [dbData, period, isLoading]);

  // ================= АБСОЛЮТНО ГНУЧКА МАТЕМАТИЧНА МОДЕЛЬ =================
  const stats = useMemo(() => {
    if (!rawData) return null;
    const d = rawData;

    // --- 1. Ефективність цілей (Макс 45 балів) ---
    // ТЕПЕР РАХУЄМО СУВОРО: Виконані / ВСІ В PERIOD (навіть якщо дедлайн в майбутньому)
    const allPeriodGoals = [...dbData.goals.filter(g => new Date(g.createdAt) >= new Date(new Date().getTime() - (period === 'week' ? 7 : 30) * 24 * 60 * 60 * 1000))];
    const totalGoals = allPeriodGoals.length || 1;
    const completedGoals = allPeriodGoals.filter(g => g.completed).length;
    
    const e_goals = completedGoals / totalGoals; 
    const scoreGoals = e_goals * 45; // Тепер це буде пропорційно 2/10 = 9 балів, а не 45

    // --- 2. Ефективність календаря (Макс 35 балів) ---
    const hoursRate = d.calendar.plannedHoursTotal > 0 ? d.calendar.completedHoursTotal / d.calendar.plannedHoursTotal : 0;
    const repRate = d.calendar.repetitiveTotal > 0 ? d.calendar.repetitiveCompleted / d.calendar.repetitiveTotal : 0;
    const e_calendar = (hoursRate * 0.6) + (repRate * 0.4);
    const scoreCalendar = Math.min(35, e_calendar * 35);

    // --- 3. Ефективність задач (Макс 20 балів) ---
    const taskRate = d.tasks.total > 0 ? d.tasks.completed / d.tasks.total : 0;
    const e_tasks = taskRate;
    const scoreTasks = e_tasks * 20;

    // --- ДИНАМІЧНІ МОДИФІКАТОРИ ---
    const m_system = d.calendar.longestBreakDays > 3 ? 0.8 : d.calendar.longestBreakDays === 0 ? 1.1 : 1.0;
    
    let maxCategoryHours = 0;
    let activeCategoriesCount = 0;
    d.calendar.categories.forEach(c => {
      if (c.completed > 0) activeCategoriesCount++;
      if (c.completed > maxCategoryHours) maxCategoryHours = c.completed;
    });

    const dominantRatio = d.calendar.completedHoursTotal > 0 ? maxCategoryHours / d.calendar.completedHoursTotal : 0;
    let m_diversity = 1.0;
    if (dominantRatio > 0.8) m_diversity = 0.9; 
    else if (dominantRatio <= 0.7 && activeCategoriesCount >= 3) m_diversity = 1.1; 

    // --- ГЛОБАЛЬНИЙ ІНДЕКС (ГІА) ---
    const baseScore = scoreGoals + scoreCalendar + scoreTasks;
    const finalScore = Math.min(100, Math.max(0, Math.round(baseScore * m_system * m_diversity)));

    // --- БАЛАНС ЧАСУ ---
    // Рахуємо фізичний час ТІЛЬКИ за ті дні, які ми реально прожили (effectiveDays)
    const totalPhysicalHours = d.effectiveDays * 24;
    const livingHoursDeduced = d.effectiveDays * 10; // Сон + Їжа
    const activeHoursCapacity = totalPhysicalHours - livingHoursDeduced;
    const unplannedHours = Math.max(0, activeHoursCapacity - d.calendar.completedHoursTotal);

    let conicGradientString = '';
    let currentPercentage = 0;
    d.calendar.categories.forEach(cat => {
      if (cat.completed > 0) {
        const percentage = (cat.completed / d.calendar.completedHoursTotal) * 100;
        conicGradientString += `${cat.color} ${currentPercentage}% ${currentPercentage + percentage}%, `;
        currentPercentage += percentage;
      }
    });
    conicGradientString = conicGradientString.slice(0, -2); 

    const timeDistribution = [
      ...d.calendar.categories.filter(c => c.completed > 0).map(c => ({
        ...c, percent: (c.completed / activeHoursCapacity) * 100
      })),
      { name: 'Вільний час', completed: unplannedHours, color: '#e5e7eb', percent: (unplannedHours / activeHoursCapacity) * 100 }
    ];

    return {
      scoreGoals, scoreCalendar, scoreTasks, totalGoals, completedGoals,
      m_system, m_diversity, 
      finalScore, baseScore, conicGradientString,
      activeHoursCapacity, timeDistribution
    };
  }, [rawData, dbData.goals, period]);

  const getScoreColor = (score) => {
    if (score >= 80) return '#1e8e3e';
    if (score >= 50) return '#f29900';
    return '#d93025';
  };

  if (isLoading || !stats || !rawData) return <div style={{ padding: '20px', color: '#6b7280' }}>Завантаження даних...</div>;

  return (
    <div className="analytics-wrapper">
      <div className="analytics-header">
        <h2 className="analytics-title">Системна Аналітика</h2>
        <select className="period-selector" value={period} onChange={(e) => setPeriod(e.target.value)}>
          <option value="week">Останні 7 днів</option>
          <option value="month">Останні 30 днів</option>
          <option value="year">Цей рік</option>
          <option value="all">За весь час</option>
        </select>
      </div>

      <div className="analytics-scroll-content">
        
        {/* ГІА */}
        <div className="an-card gia-card">
          <div className="gia-header">
            <h3>Глобальний Індекс Активності (ГІА)</h3>
            <span className="info-tooltip" title="Показує лише ваші досягнення в МИНУЛОМУ часі. Заплановане майбутнє не знижує бал.">?</span>
          </div>
          
          <div className="gia-main">
            <div className="gia-circle" style={{ '--score-color': getScoreColor(stats.finalScore), '--score-deg': `${(stats.finalScore / 100) * 360}deg` }}>
              <div className="gia-circle-inner">
                <span className="gia-number">{stats.finalScore}</span><span className="gia-max">/ 100</span>
              </div>
            </div>
            
            <div className="gia-breakdown">
              <div className="breakdown-item">
                <div className="bd-label-row">
                  <span className="bd-label">🎯 Цілі</span>
                  <span className="bd-score">{stats.scoreGoals.toFixed(1)} <span className="bd-score-max">/ 45 балів</span></span>
                </div>
                <div className="bd-bar-bg"><div className="bd-bar-fill" style={{ width: `${(stats.scoreGoals / 45) * 100}%`, backgroundColor: '#8e24aa' }}></div></div>
              </div>
              
              <div className="breakdown-item">
                <div className="bd-label-row">
                  <span className="bd-label">📅 Календар</span>
                  <span className="bd-score">{stats.scoreCalendar.toFixed(1)} <span className="bd-score-max">/ 35 балів</span></span>
                </div>
                <div className="bd-bar-bg"><div className="bd-bar-fill" style={{ width: `${(stats.scoreCalendar / 35) * 100}%`, backgroundColor: '#1a73e8' }}></div></div>
              </div>

              <div className="breakdown-item">
                <div className="bd-label-row">
                  <span className="bd-label">✅ Задачі</span>
                  <span className="bd-score">{stats.scoreTasks.toFixed(1)} <span className="bd-score-max">/ 20 балів</span></span>
                </div>
                <div className="bd-bar-bg"><div className="bd-bar-fill" style={{ width: `${(stats.scoreTasks / 20) * 100}%`, backgroundColor: '#1e8e3e' }}></div></div>
              </div>
            </div>
          </div>

          <div className="math-summary-box">
            <div style={{marginBottom: '6px', textAlign: 'center', fontWeight: 'bold'}}>Як розраховується фінальний бал?</div>
            <div className="math-formula">
              <span title="Сума балів Цілей, Календаря та Задач">База: {stats.baseScore.toFixed(1)}</span>
              <span className="math-sign">×</span>
              <span title="Модифікатор системності (чи є довгі паузи)">Систем.: {stats.m_system.toFixed(2)}</span>
              <span className="math-sign">×</span>
              <span title="Модифікатор різноманітності (баланс категорій)">Баланс: {stats.m_diversity.toFixed(2)}</span>
              <span className="math-sign">=</span>
              <span className="math-result">ГІА: {stats.finalScore}</span>
            </div>
          </div>
        </div>

        {/* РОЗПОДІЛ ЗА КАТЕГОРІЯМИ (Круговий графік) */}
        <div className="an-card distribution-card">
          <h3>Розподіл часу (Виконано: {rawData.calendar.completedHoursTotal} год)</h3>
          <div className="donut-container" style={{ display: 'flex', gap: '20px', alignItems: 'center', flexWrap: 'wrap' }}>
            <div className="donut-chart" style={{ width: '100px', height: '100px', borderRadius: '50%', background: `conic-gradient(${stats.conicGradientString || '#f3f4f6 0% 100%'})`, flexShrink: 0 }}>
              <div style={{ width: '70px', height: '70px', background: 'white', borderRadius: '50%', margin: '15px', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '18px', fontWeight: 'bold' }}>
                {rawData.calendar.completedHoursTotal}
              </div>
            </div>
            <div className="donut-legend" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))', gap: '8px', flex: 1 }}>
              {rawData.calendar.categories.map(cat => (
                <div key={cat.name} style={{ display: 'flex', alignItems: 'center', fontSize: '13px' }}>
                  <span style={{ width: '10px', height: '10px', backgroundColor: cat.color, borderRadius: '3px', marginRight: '6px' }}></span>
                  <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{cat.name}</span>
                  <strong>{Math.round((cat.completed / rawData.calendar.completedHoursTotal) * 100)}%</strong>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* БАЛАНС ЧАСУ (STACKED BAR) */}
        <div className="an-card time-balance-card">
          <h3>Заповненість активного часу</h3>
          <p className="card-subtitle">Всього {stats.activeHoursCapacity} годин (без урахування 10 год/добу на сон та їжу за {rawData.effectiveDays} днів)</p>
          
          <div className="stacked-bar-container" style={{ display: 'flex', height: '24px', borderRadius: '6px', overflow: 'hidden', margin: '15px 0' }}>
            {stats.timeDistribution.map(cat => (
              <div key={cat.name} style={{ width: `${cat.percent}%`, backgroundColor: cat.color, borderRight: '1px solid rgba(255,255,255,0.3)' }} title={`${cat.name}: ${cat.completed} год`}></div>
            ))}
          </div>
          
          <div className="time-legend" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: '8px' }}>
            {stats.timeDistribution.map(cat => (
              <div key={cat.name} style={{ display: 'flex', alignItems: 'center', fontSize: '13px' }}>
                <span style={{ width: '10px', height: '10px', backgroundColor: cat.color, borderRadius: '3px', marginRight: '8px' }}></span>
                <span style={{ flex: 1 }}>{cat.name}</span>
                <strong>{cat.completed}г ({Math.round(cat.percent)}%)</strong>
              </div>
            ))}
          </div>
        </div>

        {/* ДЕТАЛІЗАЦІЯ */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '15px', paddingBottom: '20px' }}>
          <div className="an-card detail-card">
            <h3>🎯 Цілі</h3>
            <div className="stat-row"><span className="stat-label">Головні:</span> <span className="stat-value">{rawData.goals.mainCompleted}/{rawData.goals.mainTotal}</span></div>
            <div className="stat-subtext mb-10" style={{marginBottom: '10px'}}>{rawData.goals.avgSpeedMain < 0 ? `Раніше дедлайну на ${Math.abs(Math.round(rawData.goals.avgSpeedMain))} дн.` : `Запізнення ${Math.round(rawData.goals.avgSpeedMain)} дн.`}</div>
            <div className="stat-row"><span className="stat-label">Підцілі:</span> <span className="stat-value">{rawData.goals.subCompleted}/{rawData.goals.subTotal}</span></div>
          </div>
          
          <div className="an-card detail-card">
            <h3>📅 Календар</h3>
            <div className="stat-row"><span className="stat-label">Повторювані:</span> <span className="stat-value">{Math.round((rawData.calendar.repetitiveCompleted / (rawData.calendar.repetitiveTotal || 1)) * 100)}%</span></div>
            <div className="stat-subtext mb-10" style={{marginBottom: '10px'}}>Виконано {rawData.calendar.repetitiveCompleted} з {rawData.calendar.repetitiveTotal}</div>
            <div className="stat-row"><span className="stat-label">Найдовша пауза:</span> <span className="stat-value">{rawData.calendar.longestBreakDays} дн.</span></div>
          </div>
        </div>

      </div>
    </div>
  );
}