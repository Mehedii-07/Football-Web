import { Injectable, inject, isDevMode } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { RUNTIME_BACKEND_ORIGIN } from '../config/runtime-env';

export const BACKEND_ORIGIN = RUNTIME_BACKEND_ORIGIN || (isDevMode() ? 'http://127.0.0.1:8000' : '');
export const API_BASE = `${BACKEND_ORIGIN}/api/v1`;

export function wsUrl(path: string): string {
  if (BACKEND_ORIGIN) {
    const wsOrigin = BACKEND_ORIGIN.replace(/^https:/, 'wss:').replace(/^http:/, 'ws:');
    return `${wsOrigin}/api/v1${path}`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/api/v1${path}`;
}

export function mediaUrl(path?: string | null): string {
  if (!path) return '';
  if (path.startsWith('http')) return path;
  return `${BACKEND_ORIGIN}${path}`;
}

@Injectable({ providedIn: 'root' })
export class ApiService {
  private http = inject(HttpClient);

  get<T>(path: string, params?: Record<string, string | number | boolean | null | undefined>): Observable<T> {
    let httpParams = new HttpParams();
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        if (v !== null && v !== undefined && v !== '') {
          httpParams = httpParams.set(k, String(v));
        }
      }
    }
    return this.http.get<T>(`${API_BASE}${path}`, { params: httpParams });
  }

  post<T>(path: string, body: unknown = {}): Observable<T> {
    return this.http.post<T>(`${API_BASE}${path}`, body);
  }

  patch<T>(path: string, body: unknown = {}): Observable<T> {
    return this.http.patch<T>(`${API_BASE}${path}`, body);
  }

  put<T>(path: string, body: unknown = {}): Observable<T> {
    return this.http.put<T>(`${API_BASE}${path}`, body);
  }

  delete<T>(path: string): Observable<T> {
    return this.http.delete<T>(`${API_BASE}${path}`);
  }

  upload<T>(path: string, formData: FormData): Observable<T> {
    return this.http.post<T>(`${API_BASE}${path}`, formData);
  }

  downloadBlob(path: string, params?: Record<string, string>): Observable<Blob> {
    let httpParams = new HttpParams();
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        httpParams = httpParams.set(k, v);
      }
    }
    return this.http.get(`${API_BASE}${path}`, { params: httpParams, responseType: 'blob' });
  }
}
