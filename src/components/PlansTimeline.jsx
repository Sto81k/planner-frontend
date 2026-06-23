import React, { useState, useEffect } from 'react';
import './PlansTimeline.css';

export default function PlansTimeline() {
  const [goals, setGoals] = useState([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newGoal, setNewGoal] = useState({ title: '', deadline: '', type: 'text', target: '' });
  const [showSubGoals, setShowSubGoals] = useState(true);
  const [isLoading, setIsLoading] = useState(true);
  const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';

  const token = localStorage.getItem('token');
  const headers = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`
  };

  // --- 1. ЗАВАНТАЖЕННЯ ЦІЛЕЙ З БД ---
  useEffect(() => {
    fetch(`${API_URL}/api/goals`, { headers })
      .then(res => res.json())
      .then(data => {
        setGoals(data);
        setIsLoading(false);
      })
      .catch(err => {
        console.error('Помилка завантаження планів:', err);
        setIsLoading(false);
      });
  }, []);

  // --- 2. СТВОРЕННЯ ЦІЛІ (З ПІДЦІЛЯМИ) ---
  const handleAddGoal = async (e) => {
    e.preventDefault();
    if (!newGoal.title || !newGoal.deadline) return;

    const createdAt = new Date().toISOString().split('T')[0];
    const isNumeric = newGoal.type === 'numeric';
    const targetValue = isNumeric ? Number(newGoal.target) : null;

    const mainGoalData = {
      title: newGoal.title,
      deadline: newGoal.deadline,
      type: newGoal.type,
      target: targetValue,
      completed: false,
      createdAt: createdAt,
      isSubGoal: false
    };

    try {
      // Зберігаємо головну ціль
      const resMain = await fetch(`${API_URL}/api/goals`, {
        method: 'POST', headers, body: JSON.stringify(mainGoalData)
      });
      const savedMainGoal = await resMain.json();
      let newGoalsToState = [savedMainGoal];

      // Якщо числова - створюємо підцілі з прив'язкою до _id головної
      if (isNumeric && targetValue > 0) {
        const startDate = new Date(createdAt);
        const endDate = new Date(newGoal.deadline);
        const daysDiff = Math.ceil((endDate - startDate) / (1000 * 3600 * 24));
        
        if (daysDiff > 7) {
          const weeks = Math.ceil(daysDiff / 7);
          const weeklyTarget = Math.floor(targetValue / weeks);
          let currentSum = 0;
          const subGoalsArray = [];

          for (let i = 1; i <= weeks; i++) {
            let subDeadline = new Date(startDate.getTime() + (i * 7 * 24 * 60 * 60 * 1000));
            if (i === weeks || subDeadline > endDate) subDeadline = endDate;

            const currentTarget = (i === weeks) ? (targetValue - currentSum) : weeklyTarget;
            currentSum += currentTarget;

            subGoalsArray.push({
              title: `Тиждень ${i}`,
              deadline: subDeadline.toISOString().split('T')[0],
              type: 'numeric',
              target: currentTarget,
              completed: false,
              createdAt: createdAt,
              isSubGoal: true,
              parentId: savedMainGoal._id, // ПРИВ'ЯЗКА ДО БД
              parentTitle: newGoal.title
            });
          }

          // Масове збереження підцілей
          const resSub = await fetch(`${API_URL}/api/goals`, {
            method: 'POST', headers, body: JSON.stringify(subGoalsArray)
          });
          const savedSubGoals = await resSub.json();
          newGoalsToState = [...newGoalsToState, ...savedSubGoals];
        }
      }

      setGoals([...goals, ...newGoalsToState]);
      setIsModalOpen(false);
      setNewGoal({ title: '', deadline: '', type: 'text', target: '' });
    } catch (err) {
      console.error('Помилка збереження цілі:', err);
    }
  };

  // --- 3. ОНОВЛЕННЯ СТАТУСУ ---
  const toggleGoal = async (goal) => {
    // Оптимістичне оновлення UI
    setGoals(goals.map(g => g._id === goal._id ? { ...g, completed: !g.completed } : g));
    try {
      await fetch(`${API_URL}/api/goals/${goal._id}`, {
        method: 'PUT', headers, body: JSON.stringify({ completed: !goal.completed })
      });
    } catch (err) { console.error('Помилка оновлення:', err); }
  };

  // --- 4. ВИДАЛЕННЯ ---
  const deleteGoal = async (goal) => {
    // Прибираємо з UI ціль та її підцілі
    setGoals(goals.filter(g => g._id !== goal._id && g.parentId !== goal._id));
    try {
      await fetch(`${API_URL}/api/goals/${goal._id}`, {
        method: 'DELETE', headers
      });
    } catch (err) { console.error('Помилка видалення:', err); }
  };

  // ================= ЛОГІКА ШКАЛИ =================
  const visibleGoals = showSubGoals ? goals : goals.filter(g => !g.isSubGoal);

  const groupedGoals = visibleGoals.reduce((acc, goal) => {
    if (!acc[goal.deadline]) acc[goal.deadline] = [];
    acc[goal.deadline].push(goal);
    return acc;
  }, {});

  const todayStr = new Date().toISOString().split('T')[0];
  const minDateTs = visibleGoals.length > 0 ? Math.min(...visibleGoals.map(g => new Date(g.createdAt).getTime())) : new Date().getTime();
  const minDateStr = new Date(minDateTs).toISOString().split('T')[0];

  const allDates = new Set([...Object.keys(groupedGoals), todayStr, minDateStr]);
  const sortedTimelineDates = Array.from(allDates).sort((a, b) => new Date(b).getTime() - new Date(a).getTime());

  if (isLoading) return <div style={{ padding: '20px', color: '#6b7280' }}>Завантаження планів...</div>;

  return (
    <div className="timeline-wrapper">
      <div className="timeline-header">
        <div className="header-actions">
          <button className={`toggle-subgoals-btn ${!showSubGoals ? 'inactive' : ''}`} onClick={() => setShowSubGoals(!showSubGoals)}>
            {showSubGoals ? 'Приховати підцілі' : 'Показати підцілі'}
          </button>
          <button className="add-goal-btn" onClick={() => setIsModalOpen(true)}>+ Додати ціль</button>
        </div>
      </div>

      <div className="timeline-container">
        <div className="timeline-axis"></div>

        {sortedTimelineDates.map((dateStr, index) => {
          const currentTs = new Date(dateStr).getTime();
          const nextDateStr = sortedTimelineDates[index + 1];
          
          let daysToNext = 0;
          if (nextDateStr) {
            const nextTs = new Date(nextDateStr).getTime();
            daysToNext = Math.max(0, (currentTs - nextTs) / (1000 * 3600 * 24));
          }

          // ДИНАМІЧНИЙ ВІДСТУП: 15px за день
          const PIXELS_PER_DAY = 15;
          const dynamicMarginBottom = Math.max(30, daysToNext * PIXELS_PER_DAY);
          
          const isToday = dateStr === todayStr;
          const groupGoals = groupedGoals[dateStr] || [];

          // РОЗРАХУНОК ПОЛОЖЕННЯ ЧЕРВОНОЇ ЛІНІЇ
          let redLineOffset = 0;
          if (isToday) {
            const now = new Date();
            const minutesPassed = now.getHours() * 60 + now.getMinutes();
            const percentOfDay = minutesPassed / 1440;
            redLineOffset = 4 - (percentOfDay * PIXELS_PER_DAY); 
          }

          return (
            <div key={dateStr} className="timeline-node" style={{ marginBottom: `${dynamicMarginBottom}px` }}>
              <div className={`node-dot ${isToday ? 'today-dot' : groupGoals.length > 0 ? 'goal-dot' : 'start-dot'}`}></div>
              
              {isToday && <div className="red-time-line" style={{ top: `${redLineOffset}px`, transition: 'top 60s linear' }}></div>}

              <div className="node-content">
                <span className={`node-date-label ${isToday ? 'today-label' : ''}`}>{dateStr} {isToday && '(Сьогодні)'}</span>
                
                {groupGoals.length > 0 && (
                  <div className="goal-cards">
                    {groupGoals.map(goal => (
                      <div key={goal._id} className={`goal-item ${goal.completed ? 'completed' : ''} ${goal.isSubGoal ? 'is-subgoal' : 'main-goal'}`}>
                        <input type="checkbox" checked={goal.completed} onChange={() => toggleGoal(goal)} className="goal-checkbox" />
                        <div className="goal-info">
                          {goal.isSubGoal && <span className="parent-ref">↳ {goal.parentTitle}</span>}
                          <span className="goal-title">{goal.title}</span>
                          {goal.type === 'numeric' && <span className="goal-numeric">{goal.isSubGoal ? 'Потрібно: ' : 'Загальна ціль: '} {goal.target}</span>}
                        </div>
                        <button onClick={() => deleteGoal(goal)} className="delete-goal-btn">✕</button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}
        {visibleGoals.length === 0 && <p className="empty-msg">Немає довготривалих планів.</p>}
      </div>

      {isModalOpen && (
        <div className="modal-overlay">
          <div className="modal-content">
            <h3>Нова ціль</h3>
            <form onSubmit={handleAddGoal} className="modal-form">
              <div className="form-group"><label>Назва цілі:</label><input required type="text" value={newGoal.title} onChange={e => setNewGoal({...newGoal, title: e.target.value})} /></div>
              <div className="form-group"><label>Кінцевий дедлайн:</label><input required type="date" value={newGoal.deadline} onChange={e => setNewGoal({...newGoal, deadline: e.target.value})} /></div>
              <div className="form-group"><label>Тип цілі:</label><select value={newGoal.type} onChange={e => setNewGoal({...newGoal, type: e.target.value})}><option value="text">Текстова</option><option value="numeric">Числова</option></select></div>
              {newGoal.type === 'numeric' && <div className="form-group"><label>Числове значення:</label><input required type="number" value={newGoal.target} onChange={e => setNewGoal({...newGoal, target: e.target.value})} /></div>}
              <div className="modal-actions"><button type="button" onClick={() => setIsModalOpen(false)} className="btn-cancel">Скасувати</button><button type="submit" className="btn-save">Зберегти</button></div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}