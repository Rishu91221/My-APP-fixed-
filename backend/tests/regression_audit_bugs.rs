//! I-9: regression suite for audit integrity edge cases.
use serde_json::json;

#[test]
fn canonical_json_sorts_object_keys() {
    let a = json!({"b": 1, "a": 2});
    let b = json!({"a": 2, "b": 1});
    let ca = platform_backend::audit::canonical_json(&a);
    let cb = platform_backend::audit::canonical_json(&b);
    assert_eq!(ca, cb);
    assert!(ca.starts_with("{"));
    assert!(ca.find("\"a\"").unwrap() < ca.find("\"b\"").unwrap());
}

#[test]
fn canonical_json_nested_objects() {
    let v = json!({"z": {"b": 1, "a": 2}, "a": [3, 1]});
    let c = platform_backend::audit::canonical_json(&v);
    assert!(c.contains("\"a\":"));
    assert!(c.contains("\"z\":"));
}

#[test]
fn canonical_json_empty_and_null() {
    assert_eq!(platform_backend::audit::canonical_json(&json!(null)), "null");
    assert_eq!(platform_backend::audit::canonical_json(&json!({})), "{}");
    assert_eq!(platform_backend::audit::canonical_json(&json!([])), "[]");
}
