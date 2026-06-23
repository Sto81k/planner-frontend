import React, { useState, useEffect } from 'react';
import './CalendarGrid.css';

// Надійно скидаємо час до півночі, щоб уникнути багів з переведенням годинників (DST)
const getStartOfWeek = (date) => {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0); 
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  return new Date(d.setDate(diff));
};

const addDays = (date, days) => {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
};

// ІДЕАЛЬНЕ форматування дати у локальному часі (без зсуву UTC)
const formatDate = (date) => {
  const d = new Date(date);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`; 
};

const formatTime = (timeValue) => {
  const h = Math.floor(timeValue);
  const m = Math.round((timeValue % 1) * 60);
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
};

export default function CalendarGrid() {
  const hours = Array.from({ length: 24 }, (_, i) => i);
  const allSlots = Array.from({ length: 96 }, (_, i) => i * 0.25);
  const durationOptions = Array.from({ length: 48 }, (_, i) => (i + 1) * 0.25);

  const [calendars, setCalendars] = useState([{ id: 'me', name: 'Мій Календар' }]);
  const [activeCalendarId, setActiveCalendarId] = useState('me');
  const isReadOnly = activeCalendarId !== 'me';
  
  const [isAddPersonModalOpen, setIsAddPersonModalOpen] = useState(false);
  const [newPersonEmail, setNewPersonEmail] = useState(''); 

  const systemType = { _id: '1', name: 'Інше', color: '#1a73e8', isSystem: true };
  const [taskTypes, setTaskTypes] = useState([systemType]);

  const [isTypeModalOpen, setIsTypeModalOpen] = useState(false);
  const [newTypeName, setNewTypeName] = useState('');
  const [newTypeColor, setNewTypeColor] = useState('#8e24aa'); 
  const colorPresets = ['#1a73e8', '#d93025', '#1e8e3e', '#f29900', '#8e24aa', '#0097a7', '#3f51b5', '#e91e63', '#795548', '#607d8b'];

  const [currentDate, setCurrentDate] = useState(new Date());
  const [events, setEvents] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  
  const [dragState, setDragState] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState(null);
  const [newTask, setNewTask] = useState({ title: '', typeId: '1', isAllDay: false, repeatable: false, repeatInterval: 1, repeatDays: [] });
  const [seriesPrompt, setSeriesPrompt] = useState(null);

  const token = localStorage.getItem('token');
  const headers = { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` };
  const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';

  useEffect(() => {
    Promise.all([
      fetch(`${API_URL}/api/calendar/events`, { headers }).then(res => res.json()),
      fetch(`${API_URL}/api/calendar/categories`, { headers }).then(res => res.json())
    ])
    .then(([fetchedEvents, fetchedCategories]) => {
      setEvents(fetchedEvents.map(ev => ({ ...ev, calendarId: 'me' })));
      setTaskTypes([systemType, ...fetchedCategories]);
      setIsLoading(false);
    })
    .catch(err => { console.error('Помилка завантаження календаря:', err); setIsLoading(false); });
  }, []);

  const handleAddPerson = async (e) => {
    e.preventDefault();
    if (!newPersonEmail.trim()) return;
    try {
      const res = await fetch(`${API_URL}/api/calendar/events/shared/${newPersonEmail.trim()}`, { headers });
      if (!res.ok) { alert('Користувача з таким Email не знайдено!'); return; }
      
      const data = await res.json();
      setCalendars([...calendars, { id: data.calendarId, name: data.name }]);
      setEvents([...events, ...data.events.map(ev => ({ ...ev, calendarId: data.calendarId }))]);
      
      setNewPersonEmail('');
      setIsAddPersonModalOpen(false);
      setActiveCalendarId(data.calendarId); 
    } catch (err) { console.error(err); }
  };

  const handleAddCustomType = async (e) => {
    e.preventDefault();
    if (!newTypeName.trim()) return;
    try {
      const res = await fetch(`${API_URL}/api/calendar/categories`, {
        method: 'POST', headers, body: JSON.stringify({ name: newTypeName.trim(), color: newTypeColor })
      });
      const newCat = await res.json();
      setTaskTypes([...taskTypes, newCat]);
      setNewTypeName('');
      setIsTypeModalOpen(false);
    } catch (err) { console.error(err); }
  };

  const handleDeleteType = async (typeId) => {
    if (typeId === '1') return;
    try {
      await fetch(`${API_URL}/api/calendar/categories/${typeId}`, { method: 'DELETE', headers });
      setTaskTypes(taskTypes.filter(t => t._id !== typeId));
      setEvents(events.map(ev => ev.categoryId === typeId ? { ...ev, categoryId: '1' } : ev));
    } catch (err) { console.error(err); }
  };

  const handleDayToggle = (dayIndex) => {
    setNewTask(prev => {
      const newDays = prev.repeatDays.includes(dayIndex) ? prev.repeatDays.filter(d => d !== dayIndex) : [...prev.repeatDays, dayIndex];
      return { ...prev, repeatDays: newDays };
    });
  };

  const handleSaveTask = async (e, applyToSeries = false) => {
    e?.preventDefault();
    if (!newTask.title) return;

    // Захист від пустого повторення
    if (newTask.repeatable && newTask.repeatDays.length === 0) {
      alert('Будь ласка, оберіть хоча б один день тижня для повторення!');
      return;
    }

    const baseEvent = {
      title: newTask.title, categoryId: newTask.typeId, isAllDay: newTask.isAllDay,
      startHour: newTask.startHour, duration: newTask.duration, completed: false,
    };

    try {
      if (editingEvent) {
        if (editingEvent.seriesId && applyToSeries) {
          await fetch(`${API_URL}/api/calendar/events/series/${editingEvent.seriesId}`, {
            method: 'PUT', headers, body: JSON.stringify({ fromDate: editingEvent.date, updates: baseEvent })
          });
          setEvents(events.map(ev => (ev.seriesId === editingEvent.seriesId && new Date(ev.date) >= new Date(editingEvent.date)) ? { ...ev, ...baseEvent } : ev));
        } else {
          const res = await fetch(`${API_URL}/api/calendar/events/${editingEvent._id}`, {
            method: 'PUT', headers, body: JSON.stringify(baseEvent)
          });
          const updated = await res.json();
          setEvents(events.map(ev => ev._id === updated._id ? { ...updated, calendarId: 'me' } : ev));
        }
      } else {
        if (newTask.repeatable) {
          const seriesId = Date.now().toString();
          let currentGenDate = new Date(newTask.date);
          const endDate = addDays(currentGenDate, 180); 
          let weekCounter = 0;
          const eventsToInsert = [];

          while (currentGenDate <= endDate) {
            const dayIdx = currentGenDate.getDay() === 0 ? 6 : currentGenDate.getDay() - 1;
            if (weekCounter % newTask.repeatInterval === 0 && newTask.repeatDays.includes(dayIdx)) {
              eventsToInsert.push({ ...baseEvent, date: formatDate(currentGenDate), seriesId });
            }
            currentGenDate = addDays(currentGenDate, 1);
            if (currentGenDate.getDay() === 1) weekCounter++; 
          }

          const res = await fetch(`${API_URL}/api/calendar/events`, {
            method: 'POST', headers, body: JSON.stringify(eventsToInsert)
          });
          const savedArr = await res.json();
          setEvents([...events, ...savedArr.map(ev => ({ ...ev, calendarId: 'me' }))]);

        } else {
          const res = await fetch(`${API_URL}/api/calendar/events`, {
            method: 'POST', headers, body: JSON.stringify({ ...baseEvent, date: newTask.date })
          });
          const saved = await res.json();
          setEvents([...events, { ...saved, calendarId: 'me' }]);
        }
      }
    } catch (err) { 
      console.error('Помилка збереження:', err); 
      alert('Виникла помилка при збереженні події.');
    }

    setIsModalOpen(false);
    setSeriesPrompt(null);
  };

  const confirmMove = async (applyToSeries) => {
    const { targetEvent, updatedData } = seriesPrompt;
    try {
      if (applyToSeries) {
        const diffDays = Math.round((new Date(updatedData.date) - new Date(targetEvent.date)) / 86400000);
        await fetch(`${API_URL}/api/calendar/events/series/${targetEvent.seriesId}`, {
          method: 'PUT', headers, body: JSON.stringify({ fromDate: targetEvent.date, updates: { startHour: updatedData.startHour, isAllDay: updatedData.isAllDay } })
        });
        
        setEvents(events.map(ev => {
          if (ev.seriesId === targetEvent.seriesId && new Date(ev.date) >= new Date(targetEvent.date)) {
            const evDate = new Date(ev.date); evDate.setDate(evDate.getDate() + diffDays);
            return { ...ev, date: formatDate(evDate), startHour: updatedData.startHour, isAllDay: updatedData.isAllDay };
          }
          return ev;
        }));
      } else {
        const res = await fetch(`${API_URL}/api/calendar/events/${targetEvent._id}`, {
          method: 'PUT', headers, body: JSON.stringify({ ...updatedData, seriesId: null })
        });
        const updated = await res.json();
        setEvents(events.map(ev => ev._id === updated._id ? { ...updated, calendarId: 'me' } : ev));
      }
    } catch (err) { console.error(err); }
    setSeriesPrompt(null);
  };

  const confirmDelete = async (applyToSeries) => {
    const targetEvent = seriesPrompt.targetEvent;
    try {
      if (applyToSeries) {
        await fetch(`${API_URL}/api/calendar/events/series/${targetEvent.seriesId}/${targetEvent.date}`, { method: 'DELETE', headers });
        setEvents(events.filter(ev => !(ev.seriesId === targetEvent.seriesId && new Date(ev.date) >= new Date(targetEvent.date))));
      } else {
        await fetch(`${API_URL}/api/calendar/events/${targetEvent._id}`, { method: 'DELETE', headers });
        setEvents(events.filter(ev => ev._id !== targetEvent._id));
      }
    } catch (err) { console.error(err); }
    setSeriesPrompt(null);
  };

  const handleDeleteClick = (ev, e) => {
    e.stopPropagation();
    if (isReadOnly) return;
    if (ev.seriesId) setSeriesPrompt({ action: 'delete', targetEvent: ev });
    else {
      setSeriesPrompt({ action: 'delete', targetEvent: ev });
      confirmDelete(false);
    }
  };

  const toggleCompleted = async (evObj, e) => {
    e.stopPropagation();
    if (isReadOnly) return;
    setEvents(events.map(ev => ev._id === evObj._id ? { ...ev, completed: !ev.completed } : ev));
    try {
      await fetch(`${API_URL}/api/calendar/events/${evObj._id}`, {
        method: 'PUT', headers, body: JSON.stringify({ completed: !evObj.completed })
      });
    } catch (err) { console.error(err); }
  };

  // --- ВДОСКОНАЛЕНИЙ DRAG LOGIC ---
  const handleMouseDown = (dateStr, slotTime) => {
    if (isReadOnly) return;
    setDragState({ date: dateStr, startHour: slotTime, currentHour: slotTime });
  };
  
  const handleMouseEnter = (dateStr, slotTime) => {
    if (dragState && dragState.date === dateStr) {
      setDragState({ ...dragState, currentHour: slotTime });
    }
  };
  
  // Тепер спрацьовує надійно, навіть якщо мишка вийшла за межі ідеальної клітинки
  const handleMouseUp = () => {
    if (dragState) {
      const start = Math.min(dragState.startHour, dragState.currentHour);
      const end = Math.max(dragState.startHour, dragState.currentHour);
      
      const dateObj = new Date(dragState.date);
      const dayIdx = dateObj.getDay() === 0 ? 6 : dateObj.getDay() - 1;

      setNewTask({ 
        title: '', 
        typeId: taskTypes.length > 0 ? taskTypes[0]._id : '1', 
        isAllDay: false, 
        repeatable: false, 
        repeatInterval: 1, 
        repeatDays: [dayIdx], // За замовчуванням обрано день, на якому ми відпустили мишку
        date: dragState.date, 
        startHour: start, 
        duration: end - start + 0.25 
      });
      setEditingEvent(null);
      setIsModalOpen(true);
      setDragState(null);
    }
  };

  const handleEventDragStart = (e, ev) => {
    if (isReadOnly) { e.preventDefault(); return; }
    e.dataTransfer.setData('text/plain', ev._id);
  };
  const handleDropEvent = (e, targetDate, targetHour, isAllDayTarget = false) => {
    e.preventDefault();
    if (isReadOnly) return;
    const eventId = e.dataTransfer.getData('text/plain');
    if (!eventId) return;
    const ev = events.find(event => event._id === eventId);
    if (!ev || (ev.date === targetDate && ev.startHour === targetHour && ev.isAllDay === isAllDayTarget)) return;

    const updatedData = { date: targetDate, startHour: targetHour !== null ? targetHour : ev.startHour, isAllDay: isAllDayTarget };
    if (ev.seriesId) setSeriesPrompt({ action: 'move', targetEvent: ev, updatedData });
    else {
      setSeriesPrompt({ action: 'move', targetEvent: ev, updatedData });
      confirmMove(false);
    }
  };

  const openEditModal = (ev, e) => {
    e.stopPropagation();
    if (isReadOnly) return;
    setEditingEvent(ev);
    setNewTask({ title: ev.title, typeId: ev.categoryId || '1', startHour: ev.startHour, duration: ev.duration, isAllDay: ev.isAllDay, date: ev.date, repeatable: !!ev.seriesId, repeatInterval: 1, repeatDays: [new Date(ev.date).getDay() === 0 ? 6 : new Date(ev.date).getDay() - 1] });
    setIsModalOpen(true);
  };

  const startOfWeek = getStartOfWeek(currentDate);
  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(startOfWeek, i);
    return { name: ['НД', 'ПН', 'ВТ', 'СР', 'ЧТ', 'ПТ', 'СБ'][d.getDay()], dateNum: d.getDate(), fullDate: formatDate(d), dayIndex: d.getDay() === 0 ? 6 : d.getDay() - 1 };
  });
  const todayStr = formatDate(new Date());

  const displayedEvents = events.filter(e => e.calendarId === activeCalendarId);

  if (isLoading) return <div style={{ padding: '20px', color: '#6b7280' }}>Завантаження календаря...</div>;

  return (
    <div className="calendar-grid-container">
      <div className="global-column-header">
        <div className="tabs" style={{ display: 'flex', gap: '5px', alignItems: 'center' }}>
          {calendars.map(cal => (
            <div key={cal.id} style={{ display: 'flex', alignItems: 'center', background: activeCalendarId === cal.id ? '#1a73e8' : '#fff', border: '1px solid #dadce0', borderRadius: '4px', overflow: 'hidden' }}>
              <button 
                style={{ background: 'none', border: 'none', padding: '6px 12px', color: activeCalendarId === cal.id ? 'white' : '#3c4043', cursor: 'pointer', fontSize: '14px' }}
                onClick={() => setActiveCalendarId(cal.id)}
              >
                {cal.name}
              </button>
              {cal.id !== 'me' && (
                <button 
                  style={{ background: 'none', border: 'none', padding: '6px 8px', color: activeCalendarId === cal.id ? 'rgba(255,255,255,0.7)' : '#9aa0a6', cursor: 'pointer', fontSize: '12px' }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setCalendars(calendars.filter(c => c.id !== cal.id));
                    setEvents(events.filter(ev => ev.calendarId !== cal.id));
                    if (activeCalendarId === cal.id) setActiveCalendarId('me');
                  }}
                  title="Видалити календар"
                >✕</button>
              )}
            </div>
          ))}
        </div>
        <div className="header-actions">
          <button className="action-text-btn" onClick={() => setIsTypeModalOpen(true)}>+ Вид задачі</button>
          <button className="action-text-btn" onClick={() => setIsAddPersonModalOpen(true)}>+ Додати людину</button>
        </div>
      </div>

      <div className="calendar-toolbar">
        <div className="toolbar-left">
          <button className="nav-btn" onClick={() => setCurrentDate(new Date())}>Сьогодні</button>
          <div className="nav-arrows">
            <button onClick={() => setCurrentDate(addDays(currentDate, -7))}>&lt;</button>
            <button onClick={() => setCurrentDate(addDays(currentDate, 7))}>&gt;</button>
          </div>
          <h2 className="current-month">
            {startOfWeek.toLocaleString('uk-UA', { month: 'long', year: 'numeric' })}
          </h2>
        </div>
        {isReadOnly && <span className="read-only-badge">Тільки для читання</span>}
      </div>

      <div className="calendar-scroll-area">
        <div className="calendar-sticky-header">
          <div className="calendar-days-header">
            <div className="gmt-spacer">GMT+3</div>
            {weekDays.map((day, idx) => (
              <div key={idx} className={`day-column-header ${day.fullDate === todayStr ? 'current-day' : ''}`}>
                <span className="day-name">{day.name}</span>
                <span className="day-number">{day.dateNum}</span>
              </div>
            ))}
          </div>

          <div className="all-day-row">
            <div className="gmt-spacer">All-day</div>
            <div className="all-day-grid">
              {weekDays.map((day, idx) => (
                <div 
                  key={`allday-${idx}`} 
                  className={`all-day-cell ${day.fullDate === todayStr ? 'current-day-col' : ''}`}
                  onDragOver={(e) => { if(!isReadOnly) e.preventDefault(); }}
                  onDrop={(e) => handleDropEvent(e, day.fullDate, null, true)}
                >
                  {displayedEvents.filter(e => e.isAllDay && e.date === day.fullDate).map(ev => {
                    const t = taskTypes.find(type => type._id === ev.categoryId) || taskTypes[0];
                    return (
                      <div 
                        key={ev._id} className={`all-day-event ${ev.completed ? 'completed-event' : ''}`} style={{backgroundColor: t.color}} 
                        onClick={(e) => openEditModal(ev, e)} draggable={!isReadOnly} onDragStart={(e) => handleEventDragStart(e, ev)}
                      >
                        {ev.seriesId && <input type="checkbox" checked={ev.completed} onChange={(e) => toggleCompleted(ev, e)} onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()} className="event-checkbox"/>}
                        <span>{ev.title}</span>
                        {!isReadOnly && <button className="delete-event-btn" onClick={(e) => handleDeleteClick(ev, e)}>✕</button>}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* ДОДАНО: глобальний обробник відпускання мишки на весь контейнер календаря */}
        <div className="calendar-body" onMouseUp={handleMouseUp} onMouseLeave={() => { if(dragState) handleMouseUp(); }}>
          <div className="calendar-time-axis">
            {hours.map((hour) => <div key={hour} className="time-slot-label">{hour !== 0 && <span>{hour.toString().padStart(2, '0')}:00</span>}</div>)}
          </div>

          <div className="calendar-main-grid">
            <div className="grid-background">
              {hours.map(hour => <div key={`bg-${hour}`} className="grid-row-line"></div>)}
            </div>

            <div className="grid-columns">
              {weekDays.map((day, idx) => (
                <div key={`col-${idx}`} className={`day-column ${day.fullDate === todayStr ? 'current-day-col' : ''}`}>
                  
                  {allSlots.map((slotTime) => {
                    const isDraggingHere = dragState && dragState.date === day.fullDate && slotTime >= Math.min(dragState.startHour, dragState.currentHour) && slotTime <= Math.max(dragState.startHour, dragState.currentHour);
                    return (
                      <div 
                        key={`slot-${slotTime}`} 
                        className={`interactive-slot ${isDraggingHere ? 'dragging' : ''} ${isReadOnly ? 'read-only-slot' : ''}`}
                        onMouseDown={() => handleMouseDown(day.fullDate, slotTime)} 
                        onMouseEnter={() => handleMouseEnter(day.fullDate, slotTime)} 
                        // onMouseUp прибрано звідси, тепер він глобальний на рівні контейнера!
                        onDragOver={(e) => { if(!isReadOnly) e.preventDefault(); }} 
                        onDrop={(e) => handleDropEvent(e, day.fullDate, slotTime, false)}
                      ></div>
                    );
                  })}

                  {day.fullDate === todayStr && <div className="red-time-indicator" style={{ top: `${(new Date().getHours() + new Date().getMinutes()/60) * 60}px` }}></div>}

                  {displayedEvents.filter(e => !e.isAllDay && e.date === day.fullDate).map(ev => {
                    const typeInfo = taskTypes.find(t => t._id === ev.categoryId) || taskTypes[0];
                    return (
                      <div 
                        key={ev._id} className={`calendar-event ${ev.completed ? 'completed-event' : ''}`} style={{ top: `${ev.startHour * 60}px`, height: `${ev.duration * 60}px`, backgroundColor: typeInfo.color }}
                        onClick={(e) => openEditModal(ev, e)} draggable={!isReadOnly} onDragStart={(e) => handleEventDragStart(e, ev)} onMouseDown={(e) => e.stopPropagation()} 
                      >
                        <div className="event-content">
                          {ev.seriesId && <input type="checkbox" checked={ev.completed} onChange={(e) => toggleCompleted(ev, e)} onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()} className="event-checkbox"/>}
                          <span className="event-title">{ev.title}</span>
                        </div>
                        {!isReadOnly && <button className="delete-event-btn" onClick={(e) => handleDeleteClick(ev, e)}>✕</button>}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {isAddPersonModalOpen && (
        <div className="modal-overlay" onMouseDown={() => setIsAddPersonModalOpen(false)}>
          <div className="modal-content mini-modal" onMouseDown={e => e.stopPropagation()}>
            <h3>Додати календар людини</h3>
            <form onSubmit={handleAddPerson} className="add-type-form">
              <input required type="email" placeholder="Введіть Email користувача..." value={newPersonEmail} onChange={e => setNewPersonEmail(e.target.value)} className="new-type-input" autoFocus />
              <div className="modal-actions">
                <button type="button" onClick={() => setIsAddPersonModalOpen(false)} className="btn-cancel">Скасувати</button>
                <button type="submit" className="btn-save">Додати</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {isModalOpen && !seriesPrompt && (
        <div className="modal-overlay" onMouseDown={() => setIsModalOpen(false)}>
          <div className="modal-content large-modal" onMouseDown={(e) => e.stopPropagation()}>
            <h3>{editingEvent ? 'Редагувати задачу' : 'Нова задача'}</h3>
            <form onSubmit={(e) => { e.preventDefault(); if (editingEvent?.seriesId) setSeriesPrompt({ action: 'edit', targetEvent: editingEvent }); else handleSaveTask(e, false); }} className="modal-form">
              <div className="form-group"><input required autoFocus type="text" className="title-input" value={newTask.title} onChange={e => setNewTask({...newTask, title: e.target.value})} placeholder="Назва задачі..." /></div>
              <div className="inline-group"><label className="checkbox-label"><input type="checkbox" checked={newTask.isAllDay} onChange={e => setNewTask({...newTask, isAllDay: e.target.checked})} />Весь день</label></div>
              {!newTask.isAllDay && (
                <div className="form-group row-group">
                  <div>
                    <label>Початок:</label>
                    <select value={newTask.startHour} onChange={e => setNewTask({...newTask, startHour: Number(e.target.value)})}>
                      {allSlots.map(val => <option key={val} value={val}>{formatTime(val)}</option>)}
                    </select>
                  </div>
                  <div>
                    <label>Тривалість:</label>
                    <select value={newTask.duration} onChange={e => setNewTask({...newTask, duration: Number(e.target.value)})}>
                      {durationOptions.map(val => { const h = Math.floor(val); const m = Math.round((val % 1) * 60); return <option key={val} value={val}>{h > 0 ? `${h} год ` : ''}{m > 0 ? `${m} хв` : ''}</option>; })}
                    </select>
                  </div>
                </div>
              )}
              <div className="form-group"><label>Вид задачі:</label><select value={newTask.typeId} onChange={e => setNewTask({...newTask, typeId: e.target.value})}>{taskTypes.map(type => <option key={type._id} value={type._id}>{type.name}</option>)}</select></div>
              <div className="form-group advanced-repeat">
                <label className="checkbox-label bold-label"><input type="checkbox" checked={newTask.repeatable} onChange={e => setNewTask({...newTask, repeatable: e.target.checked})} />Повторювати задачу</label>
                {newTask.repeatable && (
                  <div className="repeat-settings">
                    <div className="repeat-interval">Повторювати кожні: <input type="number" min="1" max="10" value={newTask.repeatInterval} onChange={e => setNewTask({...newTask, repeatInterval: Number(e.target.value)})} /> тижн.</div>
                    <div className="repeat-days">{['ПН','ВТ','СР','ЧТ','ПТ','СБ','НД'].map((d, i) => <button key={i} type="button" className={`day-circle ${newTask.repeatDays.includes(i) ? 'selected' : ''}`} onClick={() => handleDayToggle(i)}>{d}</button>)}</div>
                  </div>
                )}
              </div>
              <div className="modal-actions"><button type="button" onClick={() => setIsModalOpen(false)} className="btn-cancel">Скасувати</button><button type="submit" className="btn-save">Зберегти</button></div>
            </form>
          </div>
        </div>
      )}

      {isTypeModalOpen && (
        <div className="modal-overlay" onMouseDown={() => setIsTypeModalOpen(false)}>
          <div className="modal-content type-manager-modal" onMouseDown={e => e.stopPropagation()}>
            <div className="modal-header"><h3>Види задач</h3><button className="close-x-btn" onClick={() => setIsTypeModalOpen(false)}>✕</button></div>
            <div className="types-badge-container">
              {taskTypes.map(t => (
                <div key={t._id} className="type-edit-badge"><span className="color-dot" style={{ backgroundColor: t.color }}></span><span className="type-name-text">{t.name}</span>{!t.isSystem && (<button type="button" className="delete-badge-btn" onClick={() => handleDeleteType(t._id)} title="Видалити">✕</button>)}</div>
              ))}
            </div>
            <hr className="divider" />
            <form onSubmit={handleAddCustomType} className="add-type-form">
              <h4>Створити нову категорію</h4>
              <input required type="text" placeholder="Назва (напр. Універ)..." value={newTypeName} onChange={e => setNewTypeName(e.target.value)} className="new-type-input" />
              <div className="color-picker-section">
                <label>Колір:</label>
                <div className="presets-row">
                  {colorPresets.map(c => <div key={c} onClick={() => setNewTypeColor(c)} className={`preset-circle ${newTypeColor === c ? 'active-preset' : ''}`} style={{ backgroundColor: c }} />)}
                  <input type="color" value={newTypeColor} onChange={e => setNewTypeColor(e.target.value)} className="custom-hex-input" title="Власний колір" />
                </div>
              </div>
              <button type="submit" className="btn-save full-width-btn">Додати категорію</button>
            </form>
          </div>
        </div>
      )}

      {seriesPrompt && (
        <div className="modal-overlay">
          <div className="modal-content mini-modal">
            <h3>Зміна повторюваної події</h3>
            <p>Ця подія є частиною ланцюга. Як ви хочете застосувати зміни?</p>
            <div className="series-actions">
              <button onClick={() => { if (seriesPrompt.action === 'delete') confirmDelete(false); else if (seriesPrompt.action === 'move') confirmMove(false); else handleSaveTask(null, false); }}>Тільки цю подію</button>
              <button className="primary-action" onClick={() => { if (seriesPrompt.action === 'delete') confirmDelete(true); else if (seriesPrompt.action === 'move') confirmMove(true); else handleSaveTask(null, true); }}>Цю подію і всі майбутні</button>
            </div>
            <button className="btn-cancel full-width" onClick={() => setSeriesPrompt(null)}>Скасувати</button>
          </div>
        </div>
      )}
    </div>
  );
}