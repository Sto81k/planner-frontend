import React, { useState, useEffect } from 'react';
import './TasksList.css';

export default function TasksList() {
  const [tasks, setTasks] = useState([]);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [showCompleted, setShowCompleted] = useState(false);
  const [draggedTaskId, setDraggedTaskId] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';

  // Отримуємо токен з пам'яті браузера
  const token = localStorage.getItem('token');
  const headers = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`
  };

  // --- 1. ЧИТАННЯ (Завантаження задач з БД) ---
  useEffect(() => {
    fetch(`${API_URL}/api/tasks`, { headers })
      .then(res => res.json())
      .then(data => {
        setTasks(data);
        setIsLoading(false);
      })
      .catch(err => {
        console.error('Помилка завантаження задач:', err);
        setIsLoading(false);
      });
  }, []);

  // --- 2. СТВОРЕННЯ (Додавання в БД) ---
  const addTask = async (e) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;

    try {
      const res = await fetch(`${API_URL}/api/tasks`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ title: newTaskTitle })
      });
      const newTask = await res.json();
      setTasks([newTask, ...tasks]); // Додаємо нову задачу наверх списку
      setNewTaskTitle('');
    } catch (err) {
      console.error('Помилка створення:', err);
    }
  };

  // --- 3. ОНОВЛЕННЯ СТАТУСУ (Виконано/Не виконано) ---
  const toggleTask = async (task) => {
    // Спочатку оптимістично оновлюємо UI для швидкості
    setTasks(tasks.map(t => t._id === task._id ? { ...t, completed: !t.completed } : t));

    try {
      await fetch(`${API_URL}/api/tasks/${task._id}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ completed: !task.completed })
      });
    } catch (err) {
      console.error('Помилка оновлення:', err);
      // Якщо помилка — повертаємо як було
      setTasks(tasks.map(t => t._id === task._id ? { ...t, completed: task.completed } : t));
    }
  };

  // --- 4. ЗАКРІПЛЕННЯ (Зірочка) ---
  const togglePin = async (task) => {
    setTasks(tasks.map(t => t._id === task._id ? { ...t, isPinned: !t.isPinned } : t));
    try {
      await fetch(`${API_URL}/api/tasks/${task._id}`, {
        method: 'PUT',
        headers,
        body: JSON.stringify({ isPinned: !task.isPinned })
      });
    } catch (err) {
      console.error('Помилка закріплення:', err);
    }
  };

  // --- 5. ВИДАЛЕННЯ ---
  const deleteTask = async (id) => {
    setTasks(tasks.filter(t => t._id !== id));
    try {
      await fetch(`${API_URL}/api/tasks/${id}`, {
        method: 'DELETE',
        headers
      });
    } catch (err) {
      console.error('Помилка видалення:', err);
    }
  };

  // Drag and drop логіка (змінює порядок локально)
  const onDragStart = (e, id) => {
    setDraggedTaskId(id);
    e.dataTransfer.effectAllowed = 'move';
    setTimeout(() => e.target.classList.add('dragging'), 0);
  };

  const onDragOver = (e) => e.preventDefault();

  const onDrop = (e, targetId) => {
    e.preventDefault();
    if (!draggedTaskId || draggedTaskId === targetId) return;

    const newTasks = [...tasks];
    const draggedIdx = newTasks.findIndex(t => t._id === draggedTaskId);
    const targetIdx = newTasks.findIndex(t => t._id === targetId);
    
    const [draggedTask] = newTasks.splice(draggedIdx, 1);
    newTasks.splice(targetIdx, 0, draggedTask);
    
    setTasks(newTasks);
    setDraggedTaskId(null);
    document.querySelectorAll('.dragging').forEach(el => el.classList.remove('dragging'));
  };

  // Зверни увагу: MongoDB використовує _id замість id
  const activeTasks = tasks.filter(t => !t.completed).sort((a, b) => (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0));
  const completedTasks = tasks.filter(t => t.completed);

  if (isLoading) return <div style={{ padding: '20px', textAlign: 'center', color: '#6b7280' }}>Завантаження...</div>;

  return (
    <div className="tasks-container">
      <form onSubmit={addTask} className="add-task-form">
        <input type="text" placeholder="Додати нове завдання..." value={newTaskTitle} onChange={(e) => setNewTaskTitle(e.target.value)} className="task-input" />
        <button type="submit" className="add-button">+</button>
      </form>

      <div className="tasks-list">
        {activeTasks.map(task => (
          <div 
            key={task._id} 
            className={`task-item ${task.isPinned ? 'pinned' : ''}`}
            draggable
            onDragStart={(e) => onDragStart(e, task._id)}
            onDragEnd={(e) => e.currentTarget.classList.remove('dragging')}
            onDragOver={onDragOver}
            onDrop={(e) => onDrop(e, task._id)}
          >
            <div className="drag-handle-tasks">⋮⋮</div>
            <input type="checkbox" checked={task.completed} onChange={() => toggleTask(task)} className="task-checkbox" />
            <span className="task-title">{task.title}</span>
            <button onClick={() => togglePin(task)} className="pin-button" style={{ color: task.isPinned ? '#f29900' : '#d1d5db' }}>★</button>
            <button onClick={() => deleteTask(task._id)} className="delete-button">✕</button>
          </div>
        ))}
        {activeTasks.length === 0 && <p className="empty-msg">Немає активних завдань</p>}
      </div>

      {completedTasks.length > 0 && (
        <div className="completed-tasks-section">
          <button type="button" className="completed-toggle-btn" onClick={() => setShowCompleted(!showCompleted)}>
            <span className={`arrow-icon ${showCompleted ? 'rotated' : ''}`}>▶</span> Виконані ({completedTasks.length})
          </button>
          {showCompleted && (
            <div className="tasks-list completed-list">
              {completedTasks.map(task => (
                <div key={task._id} className="task-item completed">
                  <input type="checkbox" checked={task.completed} onChange={() => toggleTask(task)} className="task-checkbox" />
                  <span className="task-title">{task.title}</span>
                  <button onClick={() => deleteTask(task._id)} className="delete-button">✕</button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}