// src/shared/ErrorBoundary.jsx
import React from 'react'

export default class ErrorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { hasError: false } }
  static getDerivedStateFromError() { return { hasError: true } }
  componentDidCatch(error, info) { /* Optionally log */ }
  render() {
    if (this.state.hasError) {
      return <div className="p-4">Something went wrong. Please try again.</div>
    }
    return this.props.children
  }
}
