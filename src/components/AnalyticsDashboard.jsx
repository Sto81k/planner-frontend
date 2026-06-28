import React, { useState, useEffect, useMemo } from 'react';
import './AnalyticsDashboard.css';

export default function AnalyticsDashboard() {
  const [startDate, setStartDate] = useState(() => {
    const d = new Date(); d.setDate(d.getDate() - 30);
    return d.toISOString().split('T')[0];
  });
  const [endDate, setEndDate] = useState(() => new Date().toISOString().split('T')[0]);
  
  const [dbData, setDbData] = useState({ goals: [], tasks: [], events: [], categories: [] });
  const [isLoading, setIsLoading] = useState(true);
  const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';

  const loadData = () => {
    const token = localStorage.getItem('token');
    const headers = { 'Authorization': `Bearer ${token}` };
    Promise.all([
      fetch(`${API_URL}/api/goals`, { headers }).then(res => res.json()),
      fetch(`${API_URL}/api/tasks`, { headers }).then(res => res.json()),
      fetch(`${API_URL}/api/calendar/events`, { headers }).then(res => res.json()),
      fetch(`${API_URL}/api/calendar/categories`, { headers }).then(res => res.json())
    ]).then(([goals, tasks, events, categories]) => {
      setDbData({ goals, tasks, events, categories });
      setIsLoading(false);
    });
  };

  useEffect(() => {
    loadData();
    window.addEventListener('dataChanged', loadData);
    return () => window.removeEventListener('dataChanged', loadData);
  }, []);

  const stats = useMemo(() => {
    if (isLoading) return null;
    
    const startObj = new Date(startDate);
    const endObj = new Date(endDate);
    const periodDays = Math.max(1, Math.ceil((endObj - startObj) / (1000 * 3600 * 24)) + 1);

    const fEvents = dbData.events.filter(e => {
      const ed = new Date(e.date);
      return ed >= startObj && ed <= endObj;
    });
    const fTasks = dbData.tasks.filter(t => new Date(t.createdAt) >= startObj && new Date(t.createdAt) <= endObj);
    const fGoals = dbData.goals.filter(g => new Date(g.createdAt) >= startObj && new Date(g.createdAt) <= endObj);

    const catMap = {};
    dbData.categories.forEach(c => catMap[c._id] = { name: c.name, color: c.color, hours: 0 });
    const defaultCat = { name: 'Інше', color: '#9ca3af', hours: 0 };

    let totalActiveHours = 0;
    const dailyHours = {};

    for (let i = 0; i < periodDays; i++) {
      const d = new Date(startObj.getTime() + i * 24 * 60 * 60 * 1000);
      dailyHours[d.toISOString().split('T')[0]] = 0;
    }

    fEvents.forEach(e => {
      if (e.completed || !e.seriesId) {
        const dur = e.duration || 1;
        totalActiveHours += dur;
        if (dailyHours[e.date] !== undefined) dailyHours[e.date] += dur;
        if (catMap[e.categoryId]) catMap[e.categoryId].hours += dur;
        else defaultCat.hours += dur;
      }
    });

    const activeDaysArr = Object.values(dailyHours);
    const avgDaily = activeDaysArr.reduce((a, b) => a + b, 0) / periodDays;
    
    let maxDayStr = Object.keys(dailyHours)[0] || '';
    let minDayStr = Object.keys(dailyHours)[0] || '';
    Object.keys(dailyHours).forEach(d => {
      if (dailyHours[d] > dailyHours[maxDayStr]) maxDayStr = d;
      if (dailyHours[d] < dailyHours[minDayStr]) minDayStr = d;
    });
    
    const half = Math.floor(activeDaysArr.length / 2);
    const firstHalfAvg = activeDaysArr.slice(half).reduce((a,b)=>a+b,0) / half || 1;
    const secondHalfAvg = activeDaysArr.slice(0, half).reduce((a,b)=>a+b,0) / half || 0;
    const trendPercent = Math.round(((secondHalfAvg - firstHalfAvg) / firstHalfAvg) * 100);

    const totalPhysicalHours = periodDays * 24;
    const sleepHours = periodDays * 10;
    const freeTime = Math.max(0, totalPhysicalHours - sleepHours - totalActiveHours);

    // Збираємо всі активні категорії та заглушку
    let rawCategoriesList = Object.values(catMap).filter(c => c.hours > 0);
    if (defaultCat.hours > 0) rawCategoriesList.push(defaultCat);
    
    // ОБ'ЄДНАННЯ ДУБЛІКАТІВ ЗА НАЗВОЮ
    const mergedMap = {};
    rawCategoriesList.forEach(c => {
      const cleanName = c.name.trim(); // Забираємо випадкові пробіли, щоб "Інше " і "Інше" рахувалися як одне
      if (mergedMap[cleanName]) {
        // Якщо така назва вже є, просто плюсуємо години
        mergedMap[cleanName].hours += c.hours;
      } else {
        // Якщо немає, створюємо новий запис (колір візьметься від першого знайденого)
        mergedMap[cleanName] = { ...c, name: cleanName };
      }
    });

    // Перетворюємо об'єкт назад у масив і сортуємо від найбільшого до найменшого
    const categoriesList = Object.values(mergedMap).sort((a,b) => b.hours - a.hours);

    const timeDistribution = [
      { name: 'Сон та Побут', color: '#cbd5e1', hours: sleepHours },
      ...categoriesList,
      { name: 'Вільний час', color: '#e5e7eb', hours: freeTime }
    ];

    const completedGoals = fGoals.filter(g => g.completed).length;
    const totalGoals = fGoals.length || 1;
    const completedTasks = fTasks.filter(t => t.completed).length;
    const totalTasks = fTasks.length || 1;

    // === БАЗОВИЙ БАЛ ===
    let baseScore = ((completedGoals/totalGoals)*40) + ((completedTasks/totalTasks)*20) + (avgDaily/8 * 40);
    if (baseScore > 100) baseScore = 100;
    
    // === ЛОГІКА МОДИФІКАТОРІВ ===
    const modifiers = [];
    if (completedGoals > 0) modifiers.push({ text: `Досягнуто цілей: ${completedGoals}`, value: `+${completedGoals * 15}`, type: 'positive' });
    if (completedTasks > 0) modifiers.push({ text: `Виконано задач: ${completedTasks}`, value: `+${completedTasks * 3}`, type: 'positive' });
    
    if (avgDaily >= 6) modifiers.push({ text: 'Висока інтенсивність (>6 год/день)', value: '+15', type: 'positive' });
    else if (avgDaily < 2) modifiers.push({ text: 'Низька активність (<2 год/день)', value: '-10', type: 'negative' });
    
    if (trendPercent > 10) modifiers.push({ text: 'Позитивний тренд активності', value: '+10', type: 'positive' });
    else if (trendPercent < -10) modifiers.push({ text: 'Спад продуктивності', value: '-10', type: 'negative' });

    // Підрахунок фінального балу з урахуванням модифікаторів
    let finalScore = Math.round(baseScore);
    modifiers.forEach(mod => {
      finalScore += parseInt(mod.value);
    });

    if (finalScore > 100) finalScore = 100;
    if (finalScore < 0) finalScore = 0;

    return {
      dailyHours, avgDaily, maxDayStr, minDayStr, trendPercent,
      timeDistribution, totalPhysicalHours, totalActiveHours, categoriesList,
      goals: { total: totalGoals, comp: completedGoals },
      tasks: { total: totalTasks, comp: completedTasks },
      finalScore, baseScore, modifiers // Повертаємо модифікатори у компонент
    };
  }, [dbData, startDate, endDate, isLoading]);

  if (isLoading || !stats) return <div style={{ padding: '20px', color: '#6b7280' }}>Завантаження глибокої аналітики...</div>;

  const chartKeys = Object.keys(stats.dailyHours).sort((a,b) => new Date(a)-new Date(b));
  const maxHoursInChart = Math.max(...Object.values(stats.dailyHours), 8);
  const getScoreColor = (s) => s >= 80 ? '#16a34a' : s >= 50 ? '#d97706' : '#dc2626';

  return (
    <div className="analytics-wrapper">
      <div className="analytics-header" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: '10px' }}>
        <h2 className="analytics-title">Системна Аналітика</h2>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <input type="date" className="period-selector" value={startDate} onChange={e => setStartDate(e.target.value)} />
          <span style={{color: '#6b7280', fontSize: '13px'}}>-</span>
          <input type="date" className="period-selector" value={endDate} onChange={e => setEndDate(e.target.value)} />
        </div>
      </div>

      <div className="analytics-scroll-content">
        
        {/* БЛОК 1: ГІА ТА ДЕТАЛІЗОВАНИЙ БАЛАНС */}
        <div className="an-card">
          <h3>Глобальний Індекс Активності (ГІА)</h3>
          <div style={{ display: 'flex', gap: '20px', alignItems: 'flex-start', flexWrap: 'wrap' }}>
            <div className="gia-circle" style={{ width: '100px', height: '100px', borderRadius: '50%', background: `conic-gradient(${getScoreColor(stats.finalScore)} ${(stats.finalScore/100)*360}deg, #f1f5f9 0deg)`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <div style={{ width: '80px', height: '80px', background: 'white', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '26px', fontWeight: 'bold', color: '#0f172a' }}>
                {stats.finalScore}
              </div>
            </div>
            
            <div style={{ flex: 1, minWidth: '200px' }}>
              <p style={{ margin: '0 0 15px 0', fontSize: '14px', color: '#475569', lineHeight: '1.4' }}>
                Базовий розрахунок ефективності за обраний період становить <strong>{Math.round(stats.baseScore)} балів</strong>.
              </p>
              
              <div style={{ fontSize: '12px', fontWeight: '600', color: '#1f2937', marginBottom: '8px' }}>Структура активного часу ({stats.totalActiveHours} год):</div>
              
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginBottom: '15px' }}>
                {stats.categoriesList.length === 0 ? (
                   <div style={{fontSize: '12px', color: '#9ca3af'}}>Немає активності в цьому періоді</div>
                ) : (
                  stats.categoriesList.map(c => {
                    const percent = stats.totalActiveHours > 0 ? Math.round((c.hours / stats.totalActiveHours) * 100) : 0;
                    return (
                      <div key={c.name} style={{ display: 'flex', alignItems: 'center', fontSize: '13px' }}>
                        <div style={{ width: '10px', height: '10px', backgroundColor: c.color, borderRadius: '2px', marginRight: '8px' }}></div>
                        <span style={{ flex: 1, color: '#4b5563' }}>{c.name}</span>
                        <span style={{ fontWeight: '600', color: '#111827', marginRight: '10px' }}>{c.hours}г</span>
                        <span style={{ width: '35px', textAlign: 'right', color: '#6b7280', fontSize: '12px' }}>{percent}%</span>
                      </div>
                    )
                  })
                )}
              </div>

              {/* ОСЬ ПРАВИЛЬНИЙ ВАРІАНТ */}
              <div style={{ fontSize: '11px', fontWeight: '600', color: '#64748b', marginBottom: '4px', marginTop: '12px' }}>Співвідношення активного часу:</div>
              <div style={{ display: 'flex', height: '12px', borderRadius: '4px', overflow: 'hidden', backgroundColor: '#f1f5f9' }}>
                {stats.categoriesList.map(c => (
                  <div 
                    key={c.name} 
                    style={{ 
                      width: `${stats.totalActiveHours > 0 ? (c.hours / stats.totalActiveHours) * 100 : 0}%`, 
                      backgroundColor: c.color 
                    }} 
                    title={`${c.name}: ${c.hours}г (${Math.round((c.hours / stats.totalActiveHours) * 100)}%)`} 
                  />
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* БЛОК 2: ДИНАМІКА КАЛЕНДАРЯ */}
        <div className="an-card">
          <h3>Динаміка Календаря</h3>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', color: '#475569' }}>
            <span>Середня активність: <strong>{stats.avgDaily.toFixed(1)} год/день</strong></span>
            <span className={`trend-badge ${stats.trendPercent > 0 ? 'trend-up' : stats.trendPercent < 0 ? 'trend-down' : 'trend-flat'}`} style={{ marginTop: 0 }}>
              {stats.trendPercent > 0 ? '↗' : stats.trendPercent < 0 ? '↘' : '→'} {Math.abs(stats.trendPercent)}%
            </span>
          </div>

          <div className="chart-container">
            {chartKeys.map((date, idx) => {
              const h = stats.dailyHours[date];
              const isBest = date === stats.maxDayStr;
              const isWorst = date === stats.minDayStr;
              return (
                <div key={date} className="chart-bar-wrapper">
                  <div className="chart-tooltip">{date}: {h} год</div>
                  <div className="chart-bar" style={{ height: `${(h/maxHoursInChart)*100}%`, backgroundColor: isBest ? '#22c55e' : isWorst ? '#ef4444' : '#3b82f6' }} />
                  {idx % Math.ceil(chartKeys.length/7) === 0 && <div className="chart-label">{date.slice(8,10)}</div>}
                </div>
              );
            })}
          </div>
        </div>

        {/* БЛОК 3: ЕФЕКТИВНІСТЬ ЦІЛЕЙ ТА ЗАДАЧ */}
        <div className="mini-donuts-grid">
          <div className="mini-donut-card">
            <div className="mini-donut" style={{ background: `conic-gradient(#8b5cf6 ${(stats.goals.comp/stats.goals.total)*360}deg, #f1f5f9 0deg)` }}>
              <div className="mini-donut-inner">{Math.round((stats.goals.comp/stats.goals.total)*100)}%</div>
            </div>
            <div>
              <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#1e293b' }}>Цілі</div>
              <div style={{ fontSize: '11px', color: '#64748b', marginTop: '2px' }}>{stats.goals.comp} з {stats.goals.total} виконано</div>
            </div>
          </div>

          <div className="mini-donut-card">
            <div className="mini-donut" style={{ background: `conic-gradient(#14b8a6 ${(stats.tasks.comp/stats.tasks.total)*360}deg, #f1f5f9 0deg)` }}>
              <div className="mini-donut-inner">{Math.round((stats.tasks.comp/stats.tasks.total)*100)}%</div>
            </div>
            <div>
              <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#1e293b' }}>Задачі</div>
              <div style={{ fontSize: '11px', color: '#64748b', marginTop: '2px' }}>{stats.tasks.comp} з {stats.tasks.total} виконано</div>
            </div>
          </div>
        </div>

        {/* БЛОК 4: СИСТЕМНІ МОДИФІКАТОРИ (ВІДНОВЛЕНО) */}
        <div className="an-card" style={{ padding: '15px' }}>
          <h3 style={{ marginBottom: '5px' }}>⚡ Системні Модифікатори</h3>
          <p style={{ fontSize: '12px', color: '#64748b', margin: '0 0 10px 0' }}>Дії, які вплинули на фінальний бал ГІА.</p>
          
          {stats.modifiers.length === 0 ? (
            <div style={{ fontSize: '13px', color: '#9ca3af', fontStyle: 'italic' }}>Немає активних модифікаторів за цей період.</div>
          ) : (
            <div className="modifiers-list" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {stats.modifiers.map((mod, idx) => (
                <div key={idx} style={{ 
                  display: 'flex', 
                  justifyContent: 'space-between', 
                  alignItems: 'center', 
                  background: mod.type === 'positive' ? '#f0fdf4' : '#fef2f2', 
                  padding: '8px 12px', 
                  borderRadius: '6px', 
                  border: `1px solid ${mod.type === 'positive' ? '#bbf7d0' : '#fecaca'}` 
                }}>
                  <span style={{ fontSize: '13px', color: '#374151' }}>{mod.text}</span>
                  <span style={{ fontSize: '14px', fontWeight: 'bold', color: mod.type === 'positive' ? '#16a34a' : '#dc2626' }}>
                    {mod.value}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

      </div>
    </div>
  );
}