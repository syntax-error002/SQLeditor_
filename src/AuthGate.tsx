import { useState } from 'react';
import { requireSupabase } from './supabase';

interface AuthGateProps {
  onClose?: () => void;
}

const AuthGate = ({ onClose }: AuthGateProps) => {
  const supabase = requireSupabase();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [view, setView] = useState<'sign-in' | 'sign-up' | 'forgot-password'>('sign-in');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSuccess(null);
    
    try {
      console.log('Attempting to sign in with Supabase...');
      // Add timeout to prevent hanging on network issues
      const signInPromise = supabase.auth.signInWithPassword({ email, password });
      const timeoutPromise = new Promise<never>((_, reject) => 
        setTimeout(() => reject(new Error('Connection timed out. Please check your internet connection.')), 15000)
      );
      
      // Race between the sign-in and timeout
      const { data, error } = await Promise.race([signInPromise, timeoutPromise]);
      
      if (error) {
        console.error('Supabase auth error:', error);
        throw error;
      }
      if (data?.user) {
        console.log('Sign in successful');
        setSuccess('Signed in successfully!');
        // Close the auth gate if onClose is provided
        if (onClose) setTimeout(onClose, 1000);
      }
    } catch (caught) {
      const error = caught as { message?: string };
      console.error('Sign in error:', error);
      if (error.message?.includes('Failed to fetch') || 
          error.message?.includes('NetworkError') || 
          error.message?.includes('ERR_NAME_NOT_RESOLVED') || 
          error.message?.includes('net::') ||
          error.message?.includes('Connection timed out')) {
        setError('Unable to connect to authentication service. Please check your internet connection and try again.');
      } else if (error.message?.includes('Invalid login credentials')) {
        setError('Invalid email or password. Please try again.');
      } else {
        setError(error.message || 'An error occurred during sign in');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSuccess(null);
    
    try {
      // Add timeout to prevent hanging on network issues
      const signUpPromise = supabase.auth.signUp({ 
        email, 
        password,
        options: {
          data: {
            name: name
          }
        }
      });
      const timeoutPromise = new Promise<never>((_, reject) => 
        setTimeout(() => reject(new Error('Connection timed out. Please check your internet connection.')), 10000)
      );
      
      // Race between the sign-up and timeout
      const { data, error } = await Promise.race([signUpPromise, timeoutPromise]);
      
      if (error) throw error;
      
      if (data?.user) {
        setSuccess('Check your email for the confirmation link!');
        // Switch to sign-in view after successful signup
        setTimeout(() => setView('sign-in'), 3000);
      }
    } catch (caught) {
      const error = caught as { message?: string };
      console.error('Sign up error:', error);
      if (error.message?.includes('Failed to fetch') || error.message?.includes('NetworkError')) {
        setError('Unable to connect to authentication service. Please check your internet connection and try again.');
      } else {
        setError(error.message || 'An error occurred during sign up');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSuccess(null);
    
    try {
      // Add timeout to prevent hanging on network issues
      const resetPromise = supabase.auth.resetPasswordForEmail(email);
      const timeoutPromise = new Promise<never>((_, reject) => 
        setTimeout(() => reject(new Error('Connection timed out. Please check your internet connection.')), 10000)
      );
      
      // Race between the password reset and timeout
      const { error } = await Promise.race([resetPromise, timeoutPromise]);
      
      if (error) throw error;
      setSuccess('Check your email for the password reset link!');
      // Switch to sign-in view after successful password reset request
      setTimeout(() => setView('sign-in'), 3000);
    } catch (caught) {
      const error = caught as { message?: string };
      console.error('Password reset error:', error);
      if (error.message?.includes('Failed to fetch') || error.message?.includes('NetworkError')) {
        setError('Unable to connect to authentication service. Please check your internet connection and try again.');
      } else {
        setError(error.message || 'error occurred during password reset');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth">
      <div className="auth-container">
        <div className="auth-hero">
          <div className="auth-hero-content">
            <h1>SQL Editor</h1>
<p>An intelligent, fast, and powerful SQL editor with built-in AI assistance to write, debug, and optimize queries effortlessly.</p>

          </div>
        </div>
        
        <div className="auth-card">
        {view === 'sign-in' && (
          <>
            <h1>Sign In</h1>
            <p className="muted">Welcome back! Sign in to continue.</p>
            
            {error && <div className="error">{error}</div>}
            {success && <div className="success">{success}</div>}
            
            <form onSubmit={handleSignIn}>
              <label htmlFor="email">Email</label>
              <input 
                id="email"
                type="text" 
                value={email} 
                onChange={(e) => setEmail(e.target.value)} 
                placeholder="your@email.com" 
                required 
              />
              
              <label htmlFor="password">Password</label>
              <div className="pw-wrap">
                <input 
                  id="password"
                  type="password" 
                  value={password} 
                  onChange={(e) => setPassword(e.target.value)} 
                  placeholder="Your password" 
                  required 
                />
              </div>
              
              <div className="auth-row">
                <div className="remember">
                  <input type="checkbox" id="remember" />
                  <label htmlFor="remember">Remember me</label>
                </div>
                <button 
                  type="button" 
                  className="link" 
                  onClick={() => {
                    setView('forgot-password');
                    setError(null);
                  }}
                >
                  Forgot password?
                </button>
              </div>
              
              <button type="submit" className="primary xl" disabled={loading}>
                {loading ? 'Signing in...' : 'Sign In'}
              </button>
            </form>
            
            <div className="auth-switch">
              Don't have an account?{' '}
              <button 
                type="button" 
                className="link" 
                onClick={() => {
                  setView('sign-up');
                  setError(null);
                }}
              >
                Sign Up
              </button>
            </div>
          </>
        )}
        
        {view === 'sign-up' && (
          <>
            <h1>Create Account</h1>
            <p className="muted">Sign up to get started with SQL Editor.</p>
            
            {error && <div className="error">{error}</div>}
            {success && <div className="success">{success}</div>}
            
            <form onSubmit={handleSignUp}>
              <label htmlFor="name">Name</label>
              <input 
                id="name"
                type="text" 
                value={name} 
                onChange={(e) => setName(e.target.value)} 
                placeholder="Your name" 
                required 
              />
              
              <label htmlFor="email">Email</label>
              <input 
                id="email"
                type="text" 
                value={email} 
                onChange={(e) => setEmail(e.target.value)} 
                placeholder="your@email.com" 
                required 
              />
              
              <label htmlFor="password">Password</label>
              <div className="pw-wrap">
                <input 
                  id="password"
                  type="password" 
                  value={password} 
                  onChange={(e) => setPassword(e.target.value)} 
                  placeholder="Choose a password" 
                  required 
                />
              </div>
              
              <button type="submit" className="primary xl" disabled={loading}>
                {loading ? 'Creating account...' : 'Create Account'}
              </button>
            </form>
            
            <div className="auth-switch">
              Already have an account?{' '}
              <button 
                type="button" 
                className="link" 
                onClick={() => {
                  setView('sign-in');
                  setError(null);
                }}
              >
                Sign In
              </button>
            </div>
          </>
        )}
        
        {view === 'forgot-password' && (
          <>
            <h1>Reset Password</h1>
            <p className="muted">Enter your email to receive a password reset link.</p>
            
            {error && <div className="error">{error}</div>}
            {success && <div className="success">{success}</div>}
            
            <form onSubmit={handleResetPassword}>
              <label htmlFor="email">Email</label>
              <input 
                id="email"
                type="text" 
                value={email} 
                onChange={(e) => setEmail(e.target.value)} 
                placeholder="your@email.com" 
                required 
              />
              
              <button type="submit" className="primary xl" disabled={loading}>
                {loading ? 'Sending link...' : 'Send Reset Link'}
              </button>
            </form>
            
            <div className="auth-switch">
              Remember your password?{' '}
              <button 
                type="button" 
                className="link" 
                onClick={() => {
                  setView('sign-in');
                  setError(null);
                }}
              >
                Sign In
              </button>
            </div>
          </>
        )}
      </div>
      </div>
    </div>
  );
};

export default AuthGate;