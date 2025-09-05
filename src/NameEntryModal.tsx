import React, { useState } from 'react';
import './App.css';

interface NameEntryModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (name: string) => void;
  userEmail: string;
}

export default function NameEntryModal({ isOpen, onClose, onSubmit, userEmail }: NameEntryModalProps) {
  const [name, setName] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    
    setIsSubmitting(true);
    try {
      await onSubmit(name.trim());
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="modal-overlay">
      <div className="name-entry-modal">
        <div className="modal-header">
          <h2>Welcome to our ecoSystem dude!</h2>
          <p>Please enter your name to get started</p>
        </div>
        
        <form onSubmit={handleSubmit} className="modal-form">
          <div className="form-group">
            <label htmlFor="userName">Your Name</label>
            <input
              id="userName"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Enter your full name"
              required
              autoFocus
              disabled={isSubmitting}
            />
          </div>
          
          <div className="form-group">
            <label>Email</label>
            <input
              type="email"
              value={userEmail}
              disabled
              className="disabled-input"
            />
          </div>
          
          <div className="modal-actions">
            <button
              type="button"
              onClick={onClose}
              className="cancel-btn"
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="submit-btn"
              disabled={!name.trim() || isSubmitting}
            >
              {isSubmitting ? '⏳ Setting up...' : '✨ Get Started'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
