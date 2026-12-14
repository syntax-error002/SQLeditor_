import { Component } from 'react'
import type { ErrorInfo, ReactNode } from 'react'

type Props = { children: ReactNode }
type State = { hasError: boolean; error: unknown }

export default class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error: unknown): State {
    return { hasError: true, error }
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error('App error:', error, info)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: 16, color: '#ff7b7b', whiteSpace: 'pre-wrap' }}>
          <h2>Something went wrong.</h2>
          <div>{this.state.error instanceof Error ? this.state.error.message : String(this.state.error)}</div>
        </div>
      )
    }
    return this.props.children
  }
}


