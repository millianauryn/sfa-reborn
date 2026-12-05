import { createMiddleware } from 'hono/factory';

export const errorHandler = createMiddleware(async (c, next) => {
  try {
    await next();
  } catch (error: any) {
    console.error('Error:', error);
    
    if (error.name === 'ZodError') {
      return c.json({ 
        error: 'Validation Error', 
        details: error.errors 
      }, 400);
    }
    
    if (error.code === 'ER_DUP_ENTRY') {
      return c.json({ error: 'Duplicate entry' }, 409);
    }
    
    if (error.code === 'ER_NO_REFERENCED_ROW_2') {
      return c.json({ error: 'Referenced record not found' }, 400);
    }
    
    return c.json({ error: 'Internal Server Error' }, 500);
  }
});

export const notFoundHandler = (c: any) => {
  return c.json({ error: 'Not Found' }, 404);
};