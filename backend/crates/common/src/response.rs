//! Envelope respons sukses seragam: `{ "success": true, "data": ... }`.

use axum::{http::StatusCode, Json};
use serde::Serialize;

#[derive(Debug, Serialize)]
pub struct ApiOk<T: Serialize> {
    pub success: bool,
    pub data: T,
}

/// `200 OK` dengan envelope standar.
pub fn ok<T: Serialize>(data: T) -> Json<ApiOk<T>> {
    Json(ApiOk { success: true, data })
}

/// `201 Created` dengan envelope standar.
pub fn created<T: Serialize>(data: T) -> (StatusCode, Json<ApiOk<T>>) {
    (StatusCode::CREATED, ok(data))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ok_wraps_data() {
        let Json(body) = ok(serde_json::json!({ "a": 1 }));
        let v = serde_json::to_value(body).unwrap();
        assert_eq!(v["success"], true);
        assert_eq!(v["data"]["a"], 1);
    }

    #[test]
    fn created_uses_201() {
        let (status, _) = created("x");
        assert_eq!(status, StatusCode::CREATED);
    }
}
