import axios, { AxiosInstance, AxiosError } from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_URL || '/api';

class ApiService {
  private client: AxiosInstance;

  constructor() {
    this.client = axios.create({
      baseURL: API_BASE_URL,
      timeout: 30000,
      headers: {
        'Content-Type': 'application/json',
      },
    });

    this.setupInterceptors();
  }

  private setupInterceptors() {
    this.client.interceptors.response.use(
      (response) => response,
      (error: AxiosError) => {
        if (error.response?.status === 401) {
          // Token expired or invalid
          localStorage.removeItem('sfa-admin-auth');
          window.location.href = '/login';
        }
        return Promise.reject(error);
      }
    );
  }

  get defaultHeaders() {
    return this.client.defaults.headers.common;
  }

  setAuthToken(token: string) {
    this.client.defaults.headers.common['Authorization'] = `Bearer ${token}`;
  }

  clearAuthToken() {
    delete this.client.defaults.headers.common['Authorization'];
  }

  // Generic request methods
  async get(url: string, params?: any) {
    const response = await this.client.get(url, { params });
    return response.data;
  }

  async post(url: string, data: any) {
    const response = await this.client.post(url, data);
    return response.data;
  }

  async put(url: string, data: any) {
    const response = await this.client.put(url, data);
    return response.data;
  }

  async delete(url: string) {
    const response = await this.client.delete(url);
    return response.data;
  }

  // Export methods - returns blob
  async exportGet(url: string, params?: any) {
    const response = await this.client.get(url, { 
      params, 
      responseType: 'blob' 
    });
    return response.data;
  }
}

export const api = new ApiService();